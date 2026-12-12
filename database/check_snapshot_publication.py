"""Verify that archived market snapshots are present in hosted PostgreSQL."""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path

from database.import_data import discover_snapshots, file_sha256, normalized_timestamp

FRESHNESS_CONFIG = Path(__file__).resolve().parents[1] / "web/src/lib/snapshot-freshness.json"
MAX_AGE_HOURS = json.loads(FRESHNESS_CONFIG.read_text(encoding="utf-8"))["maxAgeHours"]


def archive_index(root: Path) -> dict[str, dict[str, Path]]:
    index: dict[str, dict[str, Path]] = {"unusual": {}, "community": {}}
    for path, dataset in discover_snapshots(root):
        with path.open(encoding="utf-8", newline="") as source:
            first = next(csv.DictReader(source), None)
        if first is None:
            raise ValueError(f"Empty snapshot: {path}")
        timestamp = normalized_timestamp(first["scrape_timestamp"])
        if timestamp in index[dataset]:
            raise ValueError(f"Duplicate {dataset} archive timestamp: {timestamp}")
        index[dataset][timestamp] = path
    return index


def hash_match(path: Path, digest: str) -> str:
    if file_sha256(path) == digest:
        return "exact"
    original = path.read_bytes()
    lf = original.replace(b"\r\n", b"\n")
    alternate = lf.replace(b"\n", b"\r\n") if lf == original else lf
    # Initial database imports can contain the same Git CSV with Windows line endings.
    return "line endings" if hashlib.sha256(alternate).hexdigest() == digest else "conflict"


def verify_latest(cursor, index: dict[str, dict[str, Path]], *, now: datetime | None = None) -> bool:
    now = now if now is not None else datetime.now(timezone.utc)
    healthy = True
    for dataset, archive in index.items():
        if not archive:
            print(f"{dataset}: no archived CSVs found")
            healthy = False
            continue
        timestamp = max(archive)
        path = archive[timestamp]
        found = cursor.execute(
            "SELECT source_sha256 FROM snapshots WHERE dataset=%s AND collected_at=%s",
            (dataset, timestamp),
        ).fetchone()
        status = hash_match(path, found[0]) if found else "missing"
        collected = datetime.fromisoformat(timestamp)
        # Older collection timestamps omit the offset. Interpret their clock time as UTC.
        if collected.tzinfo is None:
            collected = collected.replace(tzinfo=timezone.utc)
        age = now - collected
        stale = age > timedelta(hours=MAX_AGE_HOURS)
        freshness = "STALE" if stale else "fresh"
        print(f"{dataset}: {timestamp} {path.name} — {status}, {freshness} "
              f"({age.total_seconds() / 3600:.1f}h old; limit {MAX_AGE_HOURS}h)")
        healthy &= status in {"exact", "line endings"} and not stale
    return healthy


def audit_community(cursor, archive: dict[str, Path]) -> None:
    if not archive:
        raise ValueError("No community CSVs found")
    records = dict(cursor.execute(
        "SELECT collected_at,source_sha256 FROM snapshots WHERE dataset='community'"
    ))
    counts = {status: 0 for status in ("exact", "line endings", "conflict", "missing")}
    for timestamp, path in sorted(archive.items()):
        status = hash_match(path, records[timestamp]) if timestamp in records else "missing"
        counts[status] += 1
        if status in {"conflict", "missing"}:
            print(f"{status.upper()} {timestamp} {path.name}")
    database_only = sorted(records.keys() - archive.keys())
    for timestamp in database_only:
        print(f"DATABASE ONLY {timestamp}")
    print(f"Community archive: {len(archive)} CSVs, {min(archive)} through {max(archive)}")
    print(f"PostgreSQL: {len(records)} community records, {len(database_only)} database-only")
    print("Community reconciliation: " + "; ".join(f"{status}={count}" for status, count in counts.items()))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--processed-root", type=Path, default=Path("data/processed"))
    parser.add_argument("--audit-community", action="store_true")
    args = parser.parse_args()
    import psycopg

    index = archive_index(args.processed_root)
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=15) as connection, connection.cursor() as cursor:
        cursor.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        if args.audit_community:
            audit_community(cursor, index["community"])
        elif not verify_latest(cursor, index):
            raise SystemExit("Each feed must have a fresh archived snapshot that matches PostgreSQL.")


if __name__ == "__main__":
    main()
