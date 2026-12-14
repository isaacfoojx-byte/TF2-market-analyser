INSERT INTO snapshots (
  snapshot_id, dataset, collected_at, source_file, source_sha256,
  imported_at, market_count, priced_observation_count
)
SELECT id, dataset, collected_at, 'smoke-fixture.csv', 'smoke-' || id, collected_at, 1, 1
FROM (VALUES
  (1, 'unusual', '2026-07-21T00:59:16'),
  (2, 'unusual', '2026-10-03T05:17:00Z'),
  (3, 'unusual', '2026-11-13T06:42:16Z'),
  (4, 'unusual', '2026-12-11T17:56:25Z'),
  (5, 'unusual', '2026-12-11T18:04:47Z'),
  (6, 'community', '2026-08-07T15:30:49'),
  (7, 'community', '2026-09-16T05:17:45'),
  (8, 'community', '2026-11-13T07:20:11'),
  (9, 'community', '2026-11-24T10:27:12'),
  (10, 'community', '2026-12-11T15:50:05')
) AS samples(id, dataset, collected_at);

INSERT INTO markets (
  market_id, stable_id, dataset, defindex, effect_id, item_name, effect_name,
  quality, craftable, first_seen_at, last_seen_at
) VALUES
  (1, 'tf2:unusual:378:30:tradable:craftable', 'unusual', 378, 30, 'Team Captain',
   'Blizzardy Storm', NULL, TRUE, '2026-07-21T00:59:16', '2026-12-11T18:04:47Z'),
  (2, 'tf2:community:3531a938508027d7e9e7c71765ba859a', 'community', NULL, NULL,
   'Tour of Duty Ticket', NULL, 'Unique', TRUE, '2026-08-07T15:30:49', '2026-12-11T15:50:05'),
  (3, 'tf2:unusual:378:13:tradable:craftable', 'unusual', 378, 13, 'Team Captain',
   'Burning Flames', NULL, TRUE, '2026-07-21T00:59:16', '2026-12-11T18:04:47Z');

INSERT INTO price_observations (snapshot_id, market_id, price_keys, price_ref) VALUES
  (1, 1, 178.90077340793152, 10871.8),
  (2, 1, 165.99999999999997, 10716.13),
  (3, 1, 166.00000000000003, 10853.91),
  (4, 1, 166.00000000000003, 10853.91),
  (6, 2, 0.39444918210714003, 25.44),
  (7, 2, 0.4509333126791108, 29.11),
  (8, 2, 0.42899747648543246, 28.05),
  (9, 2, 0.4664678443067983, 30.5),
  (1, 3, 100, 6000),
  (5, 3, 150, 9800);

INSERT INTO current_prices (snapshot_id, market_id, price_keys, price_ref) VALUES
  (5, 1, 166.00000000000003, 10853.91),
  (10, 2, 0.4664678443067983, 30.5),
  (5, 3, 150, 9800);

INSERT INTO markets (
  market_id, stable_id, dataset, defindex, effect_id, item_name, effect_name,
  first_seen_at, last_seen_at
)
SELECT 100 + i, 'tf2:unusual:' || (1000+i) || ':30:tradable:craftable',
       'unusual', 1000+i, 30, 'A Fixture Hat ' || i, 'Blizzardy Storm',
       '2026-12-11T18:04:47Z', '2026-12-11T18:04:47Z'
FROM generate_series(1, 30) AS samples(i);

INSERT INTO current_prices (snapshot_id, market_id, price_keys, price_ref)
SELECT 5, market_id, 10, 650 FROM markets WHERE market_id >= 100;

-- Give the Unusual model peers for both the item and the effect.
INSERT INTO markets (
  market_id, stable_id, dataset, defindex, effect_id, item_name, effect_name,
  first_seen_at, last_seen_at
)
SELECT 1000 + i, 'tf2:unusual:378:' || (200+i) || ':tradable:craftable', 'unusual',
       378, 200+i, 'Team Captain', 'Model Effect ' || i, '2026-12-11T18:04:47Z', '2026-12-11T18:04:47Z'
FROM generate_series(1, 12) AS samples(i)
UNION ALL
SELECT 1100 + i, 'tf2:unusual:' || (2000+i) || ':30:tradable:craftable', 'unusual',
       2000+i, 30, 'Model Hat ' || i, 'Blizzardy Storm', '2026-12-11T18:04:47Z', '2026-12-11T18:04:47Z'
FROM generate_series(1, 12) AS samples(i);

INSERT INTO current_prices (snapshot_id, market_id, price_keys, price_ref, source_updated_at)
SELECT 5, market_id, 100 + market_id % 20, 6500, '2026-12-09T12:00:00Z'
FROM markets WHERE market_id >= 1000;

UPDATE current_prices SET source_updated_at = '2026-12-08T12:00:00Z' WHERE market_id = 1;
UPDATE current_prices SET source_updated_at = '2026-12-10T12:00:00Z' WHERE market_id = 2;

INSERT INTO listing_snapshots (
  market_id, observed_at, captured_at, provider_sku, guide_snapshot_id, key_price_ref,
  guide_keys, buy_count, sell_count, best_bid_keys, best_ask_keys
) VALUES
  (1, '2026-12-11T19:00:00Z', '2026-12-11T19:00:04Z', 'Blizzardy Storm Team Captain',
   5, 65, 166, 2, 3, 150, 160),
  (1, '2026-12-10T19:00:00Z', '2026-12-10T19:00:04Z', 'Blizzardy Storm Team Captain',
   5, 65, 166, 1, 1, 140, 180),
  (2, '2026-12-11T19:00:00Z', '2026-12-11T19:00:04Z', 'Tour of Duty Ticket',
   10, 65, 0.47, 2, 1, 0.42, 0.48);
