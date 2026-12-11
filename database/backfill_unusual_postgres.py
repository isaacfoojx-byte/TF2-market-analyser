"""Audit the archived Unusual snapshots against hosted PostgreSQL."""

from __future__ import annotations

import argparse
import csv
import os
from dataclasses import dataclass
from pathlib import Path

from database.import_data import file_sha256, normalized_timestamp


@dataclass(frozen=True)
class ArchiveSnapshot:
    path: Path
    collected_at: str
    sha256: str


def archive_manifest(root: Path) -> dict[str, ArchiveSnapshot]:
    snapshots = {}
    for path in sorted(root.glob("cleaned_*.csv")):
        with path.open(encoding="utf-8", newline="") as source:
            row = next(csv.DictReader(source), None)
        if not row:
            raise ValueError(f"Empty snapshot: {path}")
        timestamp = normalized_timestamp(row["scrape_timestamp"])
        if timestamp in snapshots:
            raise ValueError(f"Multiple archive files for {timestamp}: {path.name}")
        snapshots[timestamp] = ArchiveSnapshot(path, timestamp, file_sha256(path))
    if not snapshots:
        raise ValueError(f"No Unusual snapshots in {root}")
    return dict(sorted(snapshots.items()))


def snapshot_records(cursor) -> dict[str, tuple]:
    return {
        timestamp: (snapshot_id, sha256, markets, priced)
        for timestamp, snapshot_id, sha256, markets, priced in cursor.execute(
            "SELECT collected_at, snapshot_id, source_sha256, market_count, "
            "priced_observation_count FROM snapshots WHERE dataset = 'unusual' "
            "ORDER BY collected_at"
        )
    }


def audit(cursor, manifest: dict[str, ArchiveSnapshot]) -> None:
    records = snapshot_records(cursor)
    missing = [snapshot for time, snapshot in manifest.items() if time not in records]
    conflicts = [snapshot for time, snapshot in manifest.items()
                 if time in records and records[time][1] != snapshot.sha256]
    print(f"Archive: {len(manifest)} files, {min(manifest)} through {max(manifest)}")
    print(f"PostgreSQL: {len(records)} Unusual snapshots")
    print(f"Matching: {len(manifest) - len(missing) - len(conflicts)}; "
          f"missing: {len(missing)}; hash conflicts: {len(conflicts)}")
    for snapshot in missing:
        print(f"MISSING {snapshot.collected_at} {snapshot.path.name}")
    for snapshot in conflicts:
        print(f"CONFLICT {snapshot.collected_at} {snapshot.path.name}")
    for time in sorted(records.keys() - manifest.keys()):
        print(f"DATABASE_ONLY {time}")
    size, observations = cursor.execute(
        "SELECT pg_database_size(current_database()), "
        "pg_total_relation_size('price_observations')"
    ).fetchone()
    print(f"Database size: {size / 2**20:,.1f} MiB; "
          f"observations table and indexes: {observations / 2**20:,.1f} MiB")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--processed-root", type=Path, default=Path("data/processed"))
    args = parser.parse_args()
    import psycopg

    manifest = archive_manifest(args.processed_root)
    with psycopg.connect(os.environ["DATABASE_URL"]) as connection, connection.cursor() as cursor:
        cursor.execute("SET TRANSACTION READ ONLY")
        audit(cursor, manifest)


if __name__ == "__main__":
    main()
