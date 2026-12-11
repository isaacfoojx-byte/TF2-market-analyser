"""Audit and restore archived Unusual snapshots without changing current prices."""

from __future__ import annotations

import argparse
import csv
import hashlib
import os
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from database.import_data import normalized_timestamp
from database.import_postgres import (
    MARKET_COLUMNS,
    OBSERVATION_COLUMNS,
    _boolean_market,
    _boolean_observation,
    prepare_snapshot,
)


@dataclass(frozen=True)
class ArchiveSnapshot:
    path: Path
    collected_at: str
    sha256: str
    alternate_line_endings_sha256: str

    def matches_hash(self, digest: str) -> bool:
        return digest in (self.sha256, self.alternate_line_endings_sha256)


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
        contents = path.read_bytes()
        normalized = contents.replace(b"\r\n", b"\n")
        alternate = normalized.replace(b"\n", b"\r\n") if normalized == contents else normalized
        snapshots[timestamp] = ArchiveSnapshot(
            path, timestamp, hashlib.sha256(contents).hexdigest(), hashlib.sha256(alternate).hexdigest()
        )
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
                 if time in records and not snapshot.matches_hash(records[time][1])]
    line_endings = sum(time in records and records[time][1] != snapshot.sha256
                       and snapshot.matches_hash(records[time][1]) for time, snapshot in manifest.items())
    print(f"Archive: {len(manifest)} files, {min(manifest)} through {max(manifest)}")
    print(f"PostgreSQL: {len(records)} Unusual snapshots")
    print(f"Matching: {len(manifest) - len(missing) - len(conflicts)}; "
          f"missing: {len(missing)}; hash conflicts: {len(conflicts)}; "
          f"line-ending-only matches: {line_endings}")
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


def backfill_plan(manifest: dict[str, ArchiveSnapshot], records: dict[str, tuple]) -> set[str]:
    conflicts = [time for time, snapshot in manifest.items()
                 if time in records and not snapshot.matches_hash(records[time][1])]
    if conflicts:
        raise ValueError(f"Resolve archive hash conflicts before inserting history: {conflicts}")
    if not records or max(manifest) not in records:
        raise ValueError("The latest archived snapshot must already be published before backfilling")
    database_only = sorted(time for time in records.keys() - manifest.keys() if time <= max(manifest))
    if database_only:
        raise ValueError(f"Missing source files for existing PostgreSQL snapshots: {database_only}")
    return manifest.keys() - records.keys()


def changed_observations(prepared: list[tuple], previous: dict[str, tuple]) -> tuple[dict, list]:
    prices = {}
    changes = []
    for identity, _, observation, _, _ in prepared:
        if observation is not None:
            prices[identity] = observation[:2]
            if prices[identity] != previous.get(identity):
                changes.append((identity, _boolean_observation(observation)))
    return prices, changes


def current_catalog(cursor) -> tuple:
    return cursor.execute("""
        SELECT COUNT(*), MIN(c.snapshot_id), MAX(c.snapshot_id),
               md5(string_agg(md5(c::text), '' ORDER BY c.market_id))
        FROM current_prices c JOIN markets m USING (market_id)
        WHERE m.dataset = 'unusual'
    """).fetchone()


def copy_rows(cursor, table: str, columns: tuple[str, ...], rows) -> None:
    with cursor.copy(f"COPY {table} ({','.join(columns)}) FROM STDIN") as copy:
        for row in rows:
            copy.write_row(row)


def insert_snapshot(cursor, snapshot: ArchiveSnapshot, prepared: list[tuple], report, status: str) -> int:
    from psycopg.types.json import Jsonb

    priced = sum(observation is not None for _, _, observation, _, _ in prepared)
    snapshot_id = cursor.execute("""
        INSERT INTO snapshots (
            dataset,collected_at,source_file,source_sha256,cleaning_version,validation_status,
            imported_at,market_count,priced_observation_count,quality_report_json
        ) VALUES ('unusual',%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING snapshot_id
    """, (
        snapshot.collected_at, snapshot.path.as_posix(), snapshot.sha256,
        report.get("cleaning_version") if report else None, status,
        datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        len(prepared), priced, Jsonb(report) if report else None,
    )).fetchone()[0]

    names = ",".join(MARKET_COLUMNS)
    cursor.execute("TRUNCATE backfill_markets")
    copy_rows(cursor, "backfill_markets", MARKET_COLUMNS,
              (_boolean_market(market) for _, market, _, _, _ in prepared))
    fields = ("item_name", "effect_name", "item_type", "slot", "summary")
    latest_fields = ",".join(
        f"{field}=CASE WHEN EXCLUDED.last_seen_at > markets.last_seen_at "
        f"THEN COALESCE(EXCLUDED.{field},markets.{field}) ELSE markets.{field} END"
        for field in fields
    )
    cursor.execute(f"""
        INSERT INTO markets ({names}) SELECT {names} FROM backfill_markets
        ON CONFLICT (stable_id) DO UPDATE SET
            {latest_fields},
            first_seen_at=LEAST(markets.first_seen_at,EXCLUDED.first_seen_at),
            last_seen_at=GREATEST(markets.last_seen_at,EXCLUDED.last_seen_at)
        WHERE markets.first_seen_at > EXCLUDED.first_seen_at
           OR markets.last_seen_at < EXCLUDED.last_seen_at
    """)
    market_ids = dict(cursor.execute("""
        SELECT m.stable_id,m.market_id FROM markets m JOIN backfill_markets b USING (stable_id)
        WHERE m.dataset = 'unusual'
    """))
    if len(market_ids) != len(prepared):
        raise RuntimeError(f"Market identity verification failed for {snapshot.path.name}")
    copy_rows(cursor, "unpriced_market_presence", ("snapshot_id", "market_id", "quality_flags", "raw_row_number"),
              ((snapshot_id, market_ids[identity], flags, raw_row)
               for identity, _, observation, flags, raw_row in prepared if observation is None))
    unpriced = cursor.execute(
        "SELECT COUNT(*) FROM unpriced_market_presence WHERE snapshot_id=%s", (snapshot_id,)
    ).fetchone()[0]
    if unpriced + priced != len(prepared):
        raise RuntimeError(f"Unpriced market count mismatch for {snapshot.path.name}")
    if report:
        copy_rows(cursor, "snapshot_quality_issues", ("snapshot_id", "issue_code", "issue_kind", "affected_rows"),
                  ((snapshot_id, code, kind, int(count))
                   for kind, field in (("warning", "warning_counts"), ("rejection", "rejection_counts"))
                   for code, count in report.get(field, {}).items()))
    return snapshot_id


def insert_changes(cursor, snapshot_id: int, changes: list) -> int:
    names = ",".join(OBSERVATION_COLUMNS)
    cursor.execute("TRUNCATE backfill_changes")
    copy_rows(cursor, "backfill_changes", ("stable_id", *OBSERVATION_COLUMNS[2:]),
              ((identity, *observation) for identity, observation in changes))
    observed = ",".join(f"b.{column}" for column in OBSERVATION_COLUMNS[2:])
    inserted = cursor.execute(f"""
        INSERT INTO price_observations ({names})
        SELECT %s,m.market_id,{observed}
        FROM backfill_changes b JOIN markets m USING (stable_id)
        WHERE m.dataset = 'unusual'
        ON CONFLICT (snapshot_id,market_id) DO NOTHING
    """, (snapshot_id,)).rowcount
    verified = cursor.execute("""
        SELECT COUNT(*) FROM backfill_changes b JOIN markets m USING (stable_id)
        JOIN price_observations p ON p.market_id=m.market_id AND p.snapshot_id=%s
        WHERE m.dataset = 'unusual' AND p.price_ref=b.price_ref AND p.price_keys=b.price_keys
    """, (snapshot_id,)).fetchone()[0]
    if verified != len(changes):
        raise RuntimeError(f"Price-change verification failed for snapshot ID {snapshot_id}")
    return inserted


def verify_manifest(cursor, manifest: dict[str, ArchiveSnapshot]) -> None:
    if backfill_plan(manifest, snapshot_records(cursor)):
        raise RuntimeError("PostgreSQL does not yet contain every archived Unusual snapshot")


def apply_backfill(cursor, manifest: dict[str, ArchiveSnapshot], max_changes: int, limit_mib: int) -> tuple:
    cursor.execute("SET LOCAL lock_timeout = '20s'")
    cursor.execute("LOCK TABLE snapshots IN SHARE ROW EXCLUSIVE MODE")
    records = snapshot_records(cursor)
    missing = backfill_plan(manifest, records)
    catalog_before = current_catalog(cursor)
    if not missing:
        print("All archive snapshots already exist with matching hashes.")
        return catalog_before
    if catalog_before[0] != records[max(records)][3] or catalog_before[1] != records[max(records)][0] or catalog_before[2] != catalog_before[1]:
        raise RuntimeError("The live Unusual catalog does not match the latest database snapshot")

    size = cursor.execute("SELECT pg_database_size(current_database())").fetchone()[0]
    if size + 512 * max_changes + 16 * 2**20 > limit_mib * 2**20:
        raise RuntimeError("Insufficient space for the conservative backfill size estimate")
    cursor.execute(f"""
        CREATE TEMP TABLE backfill_markets ON COMMIT DROP AS
        SELECT {','.join(MARKET_COLUMNS)} FROM markets WITH NO DATA
    """)
    cursor.execute(f"""
        CREATE TEMP TABLE backfill_changes ON COMMIT DROP AS
        SELECT NULL::text AS stable_id,{','.join(OBSERVATION_COLUMNS[2:])}
        FROM price_observations WITH NO DATA
    """)

    entries = list(manifest.values())
    previous = {}
    backfilled = total_changes = 0
    for index, snapshot in enumerate(entries):
        time = snapshot.collected_at
        is_missing = time in missing
        follows_gap = index > 0 and entries[index - 1].collected_at in missing
        precedes_gap = index + 1 < len(entries) and entries[index + 1].collected_at in missing
        if not (is_missing or follows_gap or precedes_gap):
            continue
        prepared, actual_time, report, status = prepare_snapshot(snapshot.path, "unusual")
        if actual_time != time:
            raise ValueError(f"Collection time changed for {snapshot.path.name}")
        previous, changes = changed_observations(prepared, previous if is_missing or follows_gap else {})
        if is_missing:
            snapshot_id = insert_snapshot(cursor, snapshot, prepared, report, status)
            added = insert_changes(cursor, snapshot_id, changes)
            if added != len(changes):
                raise RuntimeError(f"Unexpected existing changes for {snapshot.path.name}")
            total_changes += added
            backfilled += 1
            print(f"BACKFILLED {time} {snapshot.path.name}: {len(prepared):,} markets, {added:,} price changes")
        elif follows_gap:
            # Restore any return to the old price that the original import skipped over the gap.
            added = insert_changes(cursor, records[time][0], changes)
            total_changes += added
            print(f"BOUNDARY {time}: verified {len(changes):,} changes, inserted {added:,}")
        if total_changes > max_changes:
            raise RuntimeError("The backfill exceeded its estimated observation bound")

    verify_manifest(cursor, manifest)
    if current_catalog(cursor) != catalog_before:
        raise RuntimeError("The live Unusual price rows changed during the history backfill")
    size = cursor.execute("SELECT pg_database_size(current_database())").fetchone()[0]
    if size > limit_mib * 2**20:
        raise RuntimeError("Backfill exceeded the database size limit")
    print(f"Verified {backfilled} restored snapshots and {total_changes:,} inserted price changes.")
    return catalog_before


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--processed-root", type=Path, default=Path("data/processed"))
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--max-changes", type=int)
    parser.add_argument("--limit-mib", type=int, default=512)
    args = parser.parse_args()
    if args.apply and (args.max_changes is None or args.max_changes <= 0 or args.limit_mib <= 0):
        parser.error("--apply requires a positive --max-changes and --limit-mib")
    import psycopg

    manifest = archive_manifest(args.processed_root)
    url = os.environ["DATABASE_URL"]
    if args.apply:
        with psycopg.connect(url) as connection, connection.cursor() as cursor:
            catalog = apply_backfill(cursor, manifest, args.max_changes, args.limit_mib)
    with psycopg.connect(url) as connection, connection.cursor() as cursor:
        cursor.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        audit(cursor, manifest)
        if args.apply:
            verify_manifest(cursor, manifest)
            if current_catalog(cursor) != catalog:
                raise RuntimeError("The live Unusual catalog changed before post-commit verification")
            print(f"Verified all {len(manifest)} archive hashes after commit; live catalog unchanged.")


if __name__ == "__main__":
    main()
