"""Record when prices that were already old were set, for the web app.

The pipeline has saved backpack.tf's price date only since 10 September 2026, and
the hosted database adds a history row only when a price changes. A price left
unchanged since before then therefore has no date in that history. This takes
the dates from the first snapshots that have them. The result describes the past,
so it does not need to be rebuilt after later imports.
"""

from __future__ import annotations

import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "web/src/lib/old-price-dates.json"
# First dated snapshot of each dataset, its price column, and the smallest price
# the homepage lists (see market-repository.ts).
SOURCES = (
    ("data/processed/cleaned_2026-09-10_04-41-28.csv", "bp_price_keys_equivalent", 5.0),
    ("data/processed/non_unusual/community_prices_2026-09-10_05-19-41.csv", "price_keys_equivalent", 1.0),
)
# Only dates this old can matter: newer ones never count as out of date.
NEWEST = "2026-01-01"


def main() -> None:
    dates: dict[str, list] = {}
    for file, column, floor in SOURCES:
        with (ROOT / file).open(newline="", encoding="utf-8-sig") as source:
            for row in csv.DictReader(source):
                updated = row.get("source_updated_at", "")
                price = float(row.get(column) or 0)
                if updated and updated < NEWEST and price >= floor:
                    key = row["market_id"].removeprefix("tf2:").removesuffix(":tradable:craftable")
                    dates[key] = [round(price, 4), updated[:10]]
    OUTPUT.write_text(json.dumps(dates, separators=(",", ":"), sort_keys=True), encoding="utf-8")
    print(f"{len(dates)} old prices")


if __name__ == "__main__":
    main()
