import io
import tempfile
import unittest
from contextlib import redirect_stdout
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import Mock

from database.check_snapshot_publication import MAX_AGE_HOURS, verify_latest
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
                    cursor.execute.return_value.fetchone.return_value = (digest,)
                    log = io.StringIO()
                    with redirect_stdout(log):
                        self.assertEqual(verify_latest(cursor, archive, now=now), stale is None)
                    self.assertEqual(cursor.execute.call_count, 2)
                    for line in log.getvalue().splitlines():
                        dataset = line.split(":", 1)[0]
                        self.assertIn("exact, STALE" if dataset == stale else "exact, fresh", line)
