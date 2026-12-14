"""Exercise the maintenance backfill against a disposable PostgreSQL service."""

import csv
import os
import tempfile
import unittest
from pathlib import Path

import psycopg

from database.backfill_unusual_postgres import (
    apply_backfill,
    archive_manifest,
    current_catalog,
    snapshot_records,
    verify_manifest,
)
from database.import_postgres import import_snapshot
from database.migrate_to_postgres import SCHEMA_PATH


class BackfillIntegration(unittest.TestCase):
    def test_historical_gap_and_return_to_previous_price(self):
        url = os.environ["BACKFILL_TEST_DATABASE_URL"]
        with psycopg.connect(url) as connection:
            connection.execute(SCHEMA_PATH.read_text(encoding="utf-8"))
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)

            def write_snapshot(day, prices):
                path = root / f"cleaned_2026-08-{day:02d}.csv"
                columns = ("scrape_timestamp", "defindex", "effect_id", "item_name",
                           "bp_price_ref", "bp_price_keys_equivalent")
                with path.open("w", encoding="utf-8", newline="") as output:
                    writer = csv.writer(output)
                    writer.writerow(columns)
                    for index, price in enumerate(prices, start=100):
                        writer.writerow((f"2026-08-{day:02d}T00:00:00Z", index, 7,
                                         f"Hat {index}", price, price))
                return path

            first = write_snapshot(1, (10, 7))
            write_snapshot(2, (15, None))
            latest = write_snapshot(3, (10, 7))
            import_snapshot(url, first, "unusual")
            import_snapshot(url, latest, "unusual")
            first.write_bytes(first.read_bytes().replace(b"\r\n", b"\n"))
            manifest = archive_manifest(root)

            with psycopg.connect(url) as connection, connection.cursor() as cursor:
                before = current_catalog(cursor)
                apply_backfill(cursor, manifest, max_changes=100, limit_mib=512)
            with psycopg.connect(url) as connection, connection.cursor() as cursor:
                verify_manifest(cursor, manifest)
                self.assertEqual(current_catalog(cursor), before)
                middle = snapshot_records(cursor)["2026-08-02T00:00:00Z"]
                self.assertEqual(middle[2:], (2, 1))
                history = cursor.execute("""
                    SELECT p.price_keys FROM price_observations p
                    JOIN snapshots s USING (snapshot_id) JOIN markets m USING (market_id)
                    WHERE m.defindex=100 ORDER BY s.collected_at
                """).fetchall()
                self.assertEqual(history, [(10,), (15,), (10,)])
                self.assertEqual(cursor.execute(
                    "SELECT COUNT(*) FROM unpriced_market_presence WHERE snapshot_id=%s", (middle[0],)
                ).fetchone()[0], 1)
                first_count = cursor.execute("SELECT COUNT(*) FROM price_observations").fetchone()[0]

            with psycopg.connect(url) as connection, connection.cursor() as cursor:
                apply_backfill(cursor, manifest, max_changes=100, limit_mib=512)
                self.assertEqual(cursor.execute("SELECT COUNT(*) FROM price_observations").fetchone()[0], first_count)


if __name__ == "__main__":
    unittest.main()
