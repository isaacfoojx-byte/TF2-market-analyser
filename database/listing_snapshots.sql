CREATE TABLE IF NOT EXISTS listing_snapshots (
  market_id BIGINT NOT NULL REFERENCES markets(market_id),
  observed_at TIMESTAMPTZ NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL,
  provider_sku TEXT NOT NULL,
  guide_snapshot_id BIGINT NOT NULL REFERENCES snapshots(snapshot_id),
  key_price_ref NUMERIC NOT NULL CHECK (key_price_ref > 0),
  guide_keys NUMERIC NOT NULL CHECK (guide_keys > 0),
  buy_count INTEGER NOT NULL CHECK (buy_count >= 0),
  sell_count INTEGER NOT NULL CHECK (sell_count >= 0),
  best_bid_keys NUMERIC CHECK (best_bid_keys > 0),
  best_ask_keys NUMERIC CHECK (best_ask_keys > 0),
  CHECK (captured_at >= observed_at),
  CHECK ((buy_count = 0) = (best_bid_keys IS NULL)),
  CHECK ((sell_count = 0) = (best_ask_keys IS NULL)),
  PRIMARY KEY(market_id, observed_at)
);
