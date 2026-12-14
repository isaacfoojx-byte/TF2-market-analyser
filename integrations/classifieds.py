"""Collect a rate-limited, per-market backpack.tf classifieds snapshot."""

from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation

import requests

SNAPSHOT_URL = "https://api.backpack.tf/api/classifieds/listings/snapshot"


def listing_summary(
    payload: dict, sku: str, key_price_ref: float, now: datetime, *, craftable: bool | None = None,
) -> dict:
    if not isinstance(payload, dict) or str(payload.get("appid")) != "440" or payload.get("sku") != sku:
        raise ValueError("Classifieds response does not match the requested TF2 SKU")
    if not isinstance(payload.get("listings"), list):
        raise ValueError("Classifieds response omitted listings")
    stamp = payload.get("createdAt")
    if isinstance(stamp, bool) or not isinstance(stamp, (int, float)):
        raise ValueError("Classifieds response omitted its snapshot time")
    try:
        observed = datetime.fromtimestamp(stamp, timezone.utc)
    except (OverflowError, ValueError, OSError):
        raise ValueError("Invalid classifieds snapshot time") from None
    if observed > now:
        raise ValueError("Classifieds snapshot time is in the future")
    rate = Decimal(str(key_price_ref))
    if not rate.is_finite() or rate <= 0:
        raise ValueError("A positive refined-per-key rate is required")
    orders = {}
    for listing in payload["listings"]:
        if not isinstance(listing, dict):
            raise ValueError("Invalid classifieds listing")
        item = listing.get("item")
        if craftable is not None and isinstance(item, dict):
            if (not item.get("flag_cannot_craft", False)) != craftable:
                continue
        identity, side, currencies = listing.get("id"), listing.get("intent"), listing.get("currencies")
        if (type(identity) not in (str, int) or not identity
                or side not in ("buy", "sell") or not isinstance(currencies, dict)):
            raise ValueError("Listing omitted an ID, intent or currencies")
        identity = str(identity)
        if currencies.keys() - {"keys", "metal"}:
            raise ValueError("Unsupported classifieds currency")
        try:
            keys = Decimal(str(currencies.get("keys", 0)))
            metal = Decimal(str(currencies.get("metal", 0)))
        except InvalidOperation:
            raise ValueError("Invalid listing amount") from None
        if not all(v.is_finite() and v >= 0 for v in (keys, metal)) or keys + metal <= 0:
            raise ValueError("Invalid listing amount")
        price = keys + metal / rate
        record = (side, price)
        if identity in orders and orders[identity] != record:
            raise ValueError("Conflicting duplicate listing ID")
        orders[identity] = record
    buys = [price for side, price in orders.values() if side == "buy"]
    sells = [price for side, price in orders.values() if side == "sell"]
    return {
        "observed_at": observed,
        "buy_count": len(buys),
        "sell_count": len(sells),
        "best_bid_keys": max(buys, default=None),
        "best_ask_keys": min(sells, default=None),
    }


def fetch_snapshot(token: str, sku: str, *, quality: int, craftable: bool) -> dict:
    """One read per market. Leave scheduling and retry timing to the caller."""
    try:
        response = requests.get(
            SNAPSHOT_URL,
            params={"appid": 440, "sku": sku, "quality": quality,
                    "tradable": 1, "craftable": int(craftable), "token": token},
            allow_redirects=False,
            timeout=20,
        )
    except requests.RequestException:
        # Request exceptions can contain the URL and the user token.
        raise RuntimeError("Could not reach backpack.tf classifieds") from None
    if response.status_code == 429:
        retry = response.headers.get("Retry-After", "")
        delay = f" Retry after {retry} seconds." if retry.isdecimal() else ""
        raise RuntimeError(f"backpack.tf classifieds rate limit reached.{delay}")
    if response.status_code != 200:
        raise RuntimeError(f"backpack.tf classifieds returned HTTP {response.status_code}")
    try:
        return response.json()
    except ValueError:
        raise RuntimeError("backpack.tf classifieds did not return valid JSON") from None
