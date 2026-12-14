import unittest
from datetime import datetime, timezone
from decimal import Decimal
from unittest.mock import Mock, patch

import requests

from analytics.guide_signals import GuideQuote, guide_estimates, guide_trust
from integrations.classifieds import fetch_snapshot, listing_summary


class GuideSignalsTests(unittest.TestCase):
    def test_an_outlier_does_not_train_its_own_estimate(self):
        quotes = [
            GuideQuote(f"{hat}-{effect}", hat, effect, (10 + hat) * (1 + effect / 2))
            for hat in range(12) for effect in range(12)
        ]
        typical = guide_estimates(quotes)["0-0"]
        quotes[0] = GuideQuote("0-0", 0, 0, 500)
        quotes.append(GuideQuote("0-0-other-variant", 0, 0, 600))
        unusual = guide_estimates(quotes)["0-0"]
        self.assertEqual(typical["estimated_guide_keys"], unusual["estimated_guide_keys"])
        self.assertGreater(unusual["guide_difference_pct"], 100)
        self.assertEqual(guide_estimates([quotes[0]]), {})

    def test_trust_distinguishes_old_and_missing_update_dates(self):
        peers = ["2026-07-01"] * 5 + [None, "2027-01-01"]
        recent = guide_trust("2026-07-30", "2026-08-01", [], peers)
        stale = guide_trust("2025-08-01", "2026-08-01", ["2025-06-01", "2025-07-01"], peers)
        self.assertEqual(recent["label"], "recent")
        self.assertEqual(stale["label"], "stale")
        self.assertEqual((stale["newer_peers"], stale["dated_peers"]), (5, 5))
        for value in (None, "2027-01-01"):
            self.assertIsNone(guide_trust(value, "2026-08-01", [], peers)["score"])


class ListingTests(unittest.TestCase):
    now = datetime(2026, 8, 1, tzinfo=timezone.utc)
    sku = "Blizzardy Storm Team Captain"

    def payload(self, listings):
        return {"appid": 440, "sku": self.sku, "createdAt": self.now.timestamp(), "listings": listings}

    def test_counts_distinct_orders_and_converts_metal_with_the_guide_key_rate(self):
        buy = {"id": "1", "intent": "buy", "currencies": {"keys": 95, "metal": 30}}
        sell = {"id": "2", "intent": "sell", "currencies": {"keys": 102}}
        book = listing_summary(self.payload([buy, buy, sell]), self.sku, 60, self.now)
        self.assertEqual((book["buy_count"], book["sell_count"]), (1, 1))
        self.assertEqual(book["best_bid_keys"], Decimal("95.5"))
        self.assertEqual(book["best_ask_keys"], Decimal("102"))
        empty = listing_summary(self.payload([]), self.sku, 60, self.now)
        self.assertIsNone(empty["best_ask_keys"])
        malformed = self.payload([])
        del malformed["listings"]
        with self.assertRaisesRegex(ValueError, "omitted listings"):
            listing_summary(malformed, self.sku, 60, self.now)
        with self.assertRaisesRegex(ValueError, "requested TF2 SKU"):
            listing_summary(self.payload([]), "Unrelated Hat", 60, self.now)

    def test_craftable_snapshot_excludes_the_other_variant(self):
        wrong_variant = {"id": "a", "intent": "sell", "currencies": {"keys": 1},
                         "item": {"flag_cannot_craft": True}}
        craftable = {"id": "b", "intent": "sell", "currencies": {"keys": 2}, "item": {}}
        book = listing_summary(self.payload([wrong_variant, craftable]), self.sku, 60, self.now, craftable=True)
        self.assertEqual(book["sell_count"], 1)
        self.assertEqual(book["best_ask_keys"], Decimal("2"))

    @patch("integrations.classifieds.requests.get")
    def test_rate_limit_and_connection_errors_do_not_expose_the_token(self, get: Mock):
        get.return_value.status_code = 429
        get.return_value.headers = {"Retry-After": "60"}
        with self.assertRaisesRegex(RuntimeError, "60 seconds"):
            fetch_snapshot("test-token", self.sku, quality=5, craftable=True)
        self.assertEqual(get.call_count, 1)
        get.side_effect = requests.RequestException("URL contains test-token")
        with self.assertRaises(RuntimeError) as error:
            fetch_snapshot("test-token", self.sku, quality=5, craftable=True)
        self.assertNotIn("test-token", str(error.exception))
