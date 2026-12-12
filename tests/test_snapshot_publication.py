import io
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import MagicMock, Mock, patch

from database.check_snapshot_publication import MAX_AGE_HOURS, check_latest, main
from database.import_data import file_sha256


class SnapshotPublicationTests(unittest.TestCase):
    def test_matching_hash_still_fails_when_either_feed_is_stale(self):
        now = datetime(2026, 12, 12, 12, tzinfo=timezone.utc)
        cutoff = now - timedelta(hours=MAX_AGE_HOURS)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "snapshot.csv"
            path.write_text("record\nexample\n", encoding="utf-8")
            digest = file_sha256(path)
            for stale in (None, "unusual", "community"):
                with self.subTest(stale=stale):
                    archive = {}
                    for dataset in ("unusual", "community"):
                        timestamp = cutoff - timedelta(seconds=int(dataset == stale))
                        # Cover both the legacy offset-free and newer UTC archive formats.
                        iso = timestamp.replace(tzinfo=None).isoformat() if dataset == "community" else timestamp.isoformat().replace("+00:00", "Z")
                        archive[dataset] = {iso: path}
                    cursor = Mock()
                    cursor.execute.return_value.fetchone.return_value = (digest, cutoff.isoformat())
                    log = io.StringIO()
                    with redirect_stdout(log):
                        checks = check_latest(cursor, archive, now=now)
                    self.assertEqual([result.dataset for result in checks if result.problems], [stale] if stale else [])
                    self.assertEqual(cursor.execute.call_count, 2)
                    for line in log.getvalue().splitlines():
                        dataset = line.split(":", 1)[0]
                        self.assertIn("exact, STALE" if dataset == stale else "exact, fresh", line)

    def test_workflow_reports_both_feeds_and_alerts_only_after_all_attempts_fail(self):
        now = datetime.now(timezone.utc)
        recent = (now - timedelta(hours=1)).isoformat()
        old = (now - timedelta(hours=MAX_AGE_HOURS + 1)).isoformat()
        for stale in (None, "unusual", "community"):
            with self.subTest(stale=stale), tempfile.TemporaryDirectory() as directory:
                path = Path(directory) / "snapshot.csv"
                path.write_text("record\nexample\n", encoding="utf-8")
                summary = Path(directory) / "summary.md"
                timestamps = {feed: old if feed == stale else recent for feed in ("unusual", "community")}
                archive = {feed: {timestamp: path} for feed, timestamp in timestamps.items()}
                postgres = MagicMock()
                connection = postgres.connect.return_value.__enter__.return_value
                cursor = connection.cursor.return_value.__enter__.return_value
                digest = file_sha256(path)
                cursor.execute.return_value.fetchone.side_effect = [
                    (digest, timestamp) for timestamp in timestamps.values()
                ] * (3 if stale else 1)
                output = io.StringIO()
                with (
                    patch.dict(sys.modules, {"psycopg": postgres}),
                    patch.dict("os.environ", {"DATABASE_URL": "fixture", "GITHUB_STEP_SUMMARY": str(summary)}),
                    patch.object(sys, "argv", ["check_snapshot_publication", "--retry"]),
                    patch("database.check_snapshot_publication.archive_index", return_value=archive),
                    patch("database.check_snapshot_publication.sleep") as delay,
                    redirect_stdout(output),
                ):
                    if stale:
                        with self.assertRaises(SystemExit) as failed:
                            main()
                        self.assertEqual(failed.exception.code, 1)
                    else:
                        main()
                log = output.getvalue()
                annotations = [line for line in log.splitlines() if line.startswith("::error")]
                self.assertEqual(len(annotations), 1 if stale else 0)
                if stale:
                    self.assertIn(f"Failed after 3 attempt(s): {stale}: stale snapshot", annotations[0])
                    self.assertLess(log.index("attempt 3/3"), log.index("::error"))
                self.assertEqual(postgres.connect.call_count, 3 if stale else 1)
                self.assertEqual(delay.call_count, 2 if stale else 0)
                markdown = summary.read_text(encoding="utf-8")
                for feed, timestamp in timestamps.items():
                    freshness = "STALE" if feed == stale else "fresh"
                    rows = [row for row in markdown.splitlines() if row.startswith(f"| {feed.title()} |")]
                    self.assertEqual(len(rows), 1)
                    cells = [cell.strip() for cell in rows[0].strip("|").split("|")]
                    self.assertEqual(cells[1:3], [timestamp, timestamp])
                    self.assertEqual(cells[-2:], [freshness, "exact"])
