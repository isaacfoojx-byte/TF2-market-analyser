"""Build guide signals and collect or read observed classifieds snapshots."""

import argparse
import json
import os
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path

from analytics.guide_signals import GuideQuote, guide_estimates, guide_trust
from integrations.classifieds import fetch_snapshot, listing_summary

LISTING_SCHEMA = Path(__file__).with_name("listing_snapshots.sql")
CURRENT = """
    SELECT m.market_id,m.stable_id,m.defindex,m.effect_id,m.effect_name,m.item_name,m.dataset,
           m.tradable,m.craftable,m.quality,p.price_keys,p.key_price_ref,p.source_updated_at,
           s.snapshot_id,s.collected_at
    FROM markets m JOIN current_prices p USING (market_id) JOIN snapshots s USING (snapshot_id)
"""


def guide_signals(conn, stable_id: str) -> dict:
    market = conn.execute(CURRENT + " WHERE m.stable_id=%s", (stable_id,)).fetchone()
    if market is None:
        raise ValueError("Market does not have a published guide quote")
    estimate = None
    if market["dataset"] == "unusual":
        rows = conn.execute(
            CURRENT + " WHERE m.dataset='unusual' AND p.snapshot_id=%s ORDER BY m.stable_id",
            (market["snapshot_id"],),
        )
        quotes = [GuideQuote(r["stable_id"], r["defindex"], r["effect_id"], r["price_keys"]) for r in rows]
        estimate = guide_estimates(quotes).get(stable_id)
    history = conn.execute(
        """SELECT DISTINCT p.source_updated_at
           FROM price_observations p JOIN snapshots s USING (snapshot_id)
           WHERE p.market_id=%s AND s.collected_at<=%s AND p.source_updated_at IS NOT NULL""",
        (market["market_id"], market["collected_at"]),
    )
    # Count one peer per item identity, even if several variants of it are priced.
    peers = conn.execute(
        """
        SELECT MAX(p.source_updated_at) AS source_updated_at
        FROM markets m JOIN current_prices p USING (market_id)
        WHERE m.dataset=%s AND p.snapshot_id=%s AND
          ((m.dataset='unusual' AND m.effect_id=%s AND m.defindex<>%s)
           OR (m.dataset='community' AND m.quality=%s AND LOWER(m.item_name)<>LOWER(%s)))
        GROUP BY m.defindex,CASE WHEN m.dataset='community' THEN LOWER(m.item_name) ELSE '' END
        """,
        (market["dataset"], market["snapshot_id"], market["effect_id"], market["defindex"],
         market["quality"], market["item_name"]),
    )
    trust = guide_trust(
        market["source_updated_at"], market["collected_at"],
        [r["source_updated_at"] for r in history], [r["source_updated_at"] for r in peers],
    )
    return {
        "stable_id": stable_id, "snapshot_at": market["collected_at"], "guide_price_keys": market["price_keys"],
        "source_updated_at": market["source_updated_at"], "method": "hat_effect_log_ridge_cross_fit_v1",
        "guide_estimate": estimate, "guide_trust": trust,
    }


def read_listings(conn, stable_id: str, limit: int) -> list[dict]:
    rows = conn.execute(
        """
        SELECT l.*,s.collected_at AS guide_snapshot_at,
               l.best_ask_keys-l.best_bid_keys AS spread_keys,
               l.best_ask_keys-l.guide_keys AS ask_minus_guide_keys
        FROM listing_snapshots l JOIN markets m USING (market_id) JOIN snapshots s ON s.snapshot_id=l.guide_snapshot_id
        WHERE m.stable_id=%s ORDER BY l.observed_at DESC LIMIT %s
        """, (stable_id, limit),
    )
    return list(rows)


def capture_listings(conn, stable_id: str, token: str) -> dict:
    market = conn.execute(CURRENT + " WHERE m.stable_id=%s", (stable_id,)).fetchone()
    if market is None or market["key_price_ref"] is None:
        raise ValueError("Market needs a published quote with a refined-per-key rate")
    if not market["tradable"] or market["craftable"] is None:
        raise ValueError("Classifieds capture requires a known craftability and a tradable market")
    if market["dataset"] == "unusual" and market["effect_name"]:
        sku = f"{market['effect_name']} {market['item_name']}"
        quality = 5
    elif market["dataset"] == "community" and market["quality"] == "Unique":
        sku = market["item_name"]
        quality = 6
    else:
        raise ValueError("Classifieds pilot supports named Unusual effects and Unique community items")
    if not market["craftable"]:
        sku = f"Non-Craftable {sku}"
    payload = fetch_snapshot(token, sku, quality=quality, craftable=market["craftable"])
    captured = datetime.now(timezone.utc)
    summary = listing_summary(payload, sku, market["key_price_ref"], captured, craftable=market["craftable"])
    row = {
        **summary, "market_id": market["market_id"], "guide_snapshot_id": market["snapshot_id"],
        "guide_keys": market["price_keys"], "key_price_ref": market["key_price_ref"],
        "provider_sku": sku, "captured_at": captured,
    }
    conn.execute(
        """INSERT INTO listing_snapshots (
             market_id,observed_at,captured_at,provider_sku,guide_snapshot_id,key_price_ref,guide_keys,
             buy_count,sell_count,best_bid_keys,best_ask_keys
           ) VALUES (
             %(market_id)s,%(observed_at)s,%(captured_at)s,%(provider_sku)s,%(guide_snapshot_id)s,
             %(key_price_ref)s,%(guide_keys)s,%(buy_count)s,%(sell_count)s,%(best_bid_keys)s,%(best_ask_keys)s
           ) ON CONFLICT (market_id, observed_at) DO NOTHING""",
        row,
    )
    saved = conn.execute(
        "SELECT * FROM listing_snapshots WHERE market_id=%s AND observed_at=%s",
        (row["market_id"], row["observed_at"]),
    ).fetchone()
    return saved


def json_value(value):
    if isinstance(value, (datetime, Decimal)):
        return value.isoformat() if isinstance(value, datetime) else float(value)
    raise TypeError(f"Unsupported JSON value: {type(value).__name__}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("init-listings")
    for name in ("guide", "capture-listings", "listings"):
        command = commands.add_parser(name)
        command.add_argument("stable_id")
        if name == "listings":
            command.add_argument("--limit", type=int, choices=range(1, 31), default=30, metavar="1-30")
    args = parser.parse_args()
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        parser.error("Set DATABASE_URL")
    token = os.environ.get("BACKPACK_TF_LISTINGS_TOKEN")
    if args.command == "capture-listings" and not token:
        parser.error("Set BACKPACK_TF_LISTINGS_TOKEN")
    import psycopg
    from psycopg.rows import dict_row

    with psycopg.connect(database_url, row_factory=dict_row, connect_timeout=15) as conn:
        if args.command in {"guide", "listings"}:
            conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        if args.command == "init-listings":
            conn.execute(LISTING_SCHEMA.read_text(encoding="utf-8"))
            output = {"initialized": "listing_snapshots"}
        elif args.command == "guide":
            output = guide_signals(conn, args.stable_id)
        elif args.command == "capture-listings":
            output = capture_listings(conn, args.stable_id, token)
        else:
            output = read_listings(conn, args.stable_id, args.limit)
    print(json.dumps(output, default=json_value, allow_nan=False))


if __name__ == "__main__":
    main()
