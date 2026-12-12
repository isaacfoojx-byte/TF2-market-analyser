"""Verify that archived market snapshots are present in hosted PostgreSQL."""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from time import sleep
from typing import Callable

from database.import_data import discover_snapshots, file_sha256, normalized_timestamp

FRESHNESS_CONFIG = Path(__file__).resolve().parents[1] / "web/src/lib/snapshot-freshness.json"
MAX_AGE_HOURS = json.loads(FRESHNESS_CONFIG.read_text(encoding="utf-8"))["maxAgeHours"]
FEEDS = ("unusual", "community")


@dataclass(frozen=True)
class SnapshotCheck:
    dataset: str
    archived_at: str | None
    published_at: str | None
    age: timedelta | None
    publication: str

    @property
    def freshness(self) -> str:
        if self.age is None:
            return "Unknown"
        return "STALE" if self.age > timedelta(hours=MAX_AGE_HOURS) else "fresh"

    @property
    def problems(self) -> list[str]:
        problems = []
        if self.publication not in {"exact", "line endings"}:
            problems.append(self.publication)
        if self.freshness == "STALE":
            problems.append("stale snapshot")
        return problems


def archive_index(root: Path) -> dict[str, dict[str, Path]]:
    index: dict[str, dict[str, Path]] = {feed: {} for feed in FEEDS}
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


def check_latest(cursor, index: dict[str, dict[str, Path]], *, now: datetime | None = None) -> list[SnapshotCheck]:
    now = now if now is not None else datetime.now(timezone.utc)
    checks = []
    for dataset, archive in index.items():
        timestamp = max(archive, default=None)
        digest, published_at = cursor.execute(
            """
            SELECT (SELECT source_sha256 FROM snapshots WHERE dataset=%s AND collected_at=%s),
                   (SELECT MAX(collected_at) FROM snapshots WHERE dataset=%s)
            """,
            (dataset, timestamp, dataset),
        ).fetchone()
        if timestamp is None:
            print(f"{dataset}: no archived CSVs found")
            checks.append(SnapshotCheck(dataset, None, published_at, None, "No archived CSV"))
            continue
        path = archive[timestamp]
        publication = hash_match(path, digest) if digest is not None else "Missing PostgreSQL snapshot"
        if publication == "conflict":
            publication = "Hash mismatch"
        collected = datetime.fromisoformat(timestamp)
        # Older collection timestamps omit the offset. Interpret their clock time as UTC.
        if collected.tzinfo is None:
            collected = collected.replace(tzinfo=timezone.utc)
        age = now - collected
        check = SnapshotCheck(dataset, timestamp, published_at, age, publication)
        checks.append(check)
        print(f"{dataset}: {timestamp} {path.name} — {publication}, {check.freshness} "
              f"({age.total_seconds() / 3600:.1f}h old; limit {MAX_AGE_HOURS}h)")
    return checks


def verify_with_retries(
    check: Callable[[], list[SnapshotCheck]], *, attempts: int, summary_path: Path | None,
) -> bool:
    for attempt in range(1, attempts + 1):
        print(f"Snapshot verification attempt {attempt}/{attempts}")
        try:
            checks = check()
        except Exception as error:
            # A failed attempt can be retried even when no feed results are available.
            # Log the error type without exposing connection details.
            print(f"Snapshot verification could not run ({type(error).__name__})")
            checks = [SnapshotCheck(feed, None, None, None, "Verification unavailable") for feed in FEEDS]
        failures = [f"{result.dataset}: {', '.join(result.problems)}" for result in checks if result.problems]
        if not failures or attempt == attempts:
            break
        sleep(30)

    if summary_path is not None:
        with summary_path.open("a", encoding="utf-8") as summary:
            summary.write(
                f"### PostgreSQL snapshot verification ({attempt}/{attempts} attempts)\n\n"
                f"| Feed | Latest published (UTC) | Latest archived (UTC) | Archive age (limit {MAX_AGE_HOURS}h) | Freshness | Publication |\n"
                "| --- | --- | --- | --- | --- | --- |\n"
            )
            for result in checks:
                age = f"{result.age.total_seconds() / 3600:.1f}h" if result.age is not None else "—"
                summary.write(
                    f"| {result.dataset.title()} | {result.published_at or '—'} | {result.archived_at or '—'} | "
                    f"{age} | {result.freshness} | {result.publication} |\n"
                )
            summary.write("\n")

    if failures:
        message = f"Failed after {attempt} attempt(s): {', '.join(failures)}."
        if summary_path is not None:
            message = f"::error title=PostgreSQL snapshot verification failed::{message} See the run summary for details."
        print(message)
    return not failures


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
    parser.add_argument("--retry", action="store_true", help="Try up to three times with a 30-second delay.")
    args = parser.parse_args()
    import psycopg

    def check() -> list[SnapshotCheck]:
        index = archive_index(args.processed_root)
        with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=15) as connection, connection.cursor() as cursor:
            cursor.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
            if args.audit_community:
                audit_community(cursor, index["community"])
                return []
            return check_latest(cursor, index)

    if args.audit_community:
        check()
    else:
        summary = os.environ.get("GITHUB_STEP_SUMMARY")
        if not verify_with_retries(check, attempts=3 if args.retry else 1, summary_path=Path(summary) if summary else None):
            raise SystemExit(1)


if __name__ == "__main__":
    main()
