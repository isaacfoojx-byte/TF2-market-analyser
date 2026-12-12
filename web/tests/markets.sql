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
   'Burning Flames', NULL, TRUE, '2026-07-21T00:59:16', '2026-12-11T18:04:47Z'),
  (4, 'tf2:unusual:378:17:tradable:craftable', 'unusual', 378, 17, 'Team Captain',
   'Sunbeams', NULL, TRUE, '2026-07-21T00:59:16', '2026-12-11T18:04:47Z'),
  -- A real market whose 2019 price predates the saved dates.
  (5, 'tf2:unusual:30753:110:tradable:craftable', 'unusual', 30753, 110, 'A Hat to Kill For',
   'Starstorm Insomnia', NULL, TRUE, '2026-07-21T00:59:16', '2026-12-11T18:04:47Z');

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

-- An undated row whose date comes from the file of old prices.
INSERT INTO price_observations (snapshot_id, market_id, price_keys, price_ref) VALUES
  (1, 5, 24, 1440),
  (5, 5, 96, 6300);

INSERT INTO current_prices (snapshot_id, market_id, price_keys, price_ref) VALUES
  (5, 5, 96, 6300);

-- A price set in 2014 and only now replaced.
INSERT INTO price_observations (snapshot_id, market_id, price_keys, price_ref, source_updated_at) VALUES
  (1, 4, 20, 1200, '2014-11-21T00:00:00+00:00'),
  (5, 4, 300, 19600, '2026-12-01T00:00:00+00:00');

INSERT INTO current_prices (snapshot_id, market_id, price_keys, price_ref) VALUES
  (5, 1, 166.00000000000003, 10853.91),
  (10, 2, 0.4664678443067983, 30.5),
  (5, 3, 150, 9800);

INSERT INTO current_prices (snapshot_id, market_id, price_keys, price_ref, source_updated_at) VALUES
  (5, 4, 300, 19600, '2026-12-01T00:00:00+00:00');
