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
<<<<<<< Updated upstream
  (10, 2, 0.4664678443067983, 30.5),
  (5, 3, 150, 9800);
=======
  (10, 2, 0.4664678443067983, 30.5);

INSERT INTO markets (
  market_id, stable_id, dataset, defindex, effect_id, item_name, effect_name,
  first_seen_at, last_seen_at
) VALUES
  (3, 'tf2:unusual:378:13:tradable:craftable', 'unusual', 378, 13, 'Team Captain',
   'Burning Flames', '2026-12-11T17:56:25Z', '2026-12-11T18:04:47Z'),
  (4, 'tf2:unusual:281:13:tradable:craftable', 'unusual', 281, 13, 'Troublemaker''s Tossle Cap',
   'Burning Flames', '2026-12-11T17:56:25Z', '2026-12-11T18:04:47Z'),
  (5, 'tf2:unusual:378:14:tradable:craftable', 'unusual', 378, 14, 'Team Captain',
   'Scorching Flames', '2026-12-11T17:56:25Z', '2026-12-11T18:04:47Z');

INSERT INTO price_observations (snapshot_id, market_id, price_keys, price_ref) VALUES
  (4, 3, 100, 6500), (5, 3, 130, 8450),
  (4, 4, 40, 2600), (5, 4, 50, 3250),
  (4, 5, 80, 5200), (5, 5, 100, 6500);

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

INSERT INTO current_prices (snapshot_id, market_id, price_keys, price_ref)
SELECT snapshot_id, market_id, price_keys, price_ref
FROM price_observations WHERE snapshot_id=5 AND market_id BETWEEN 3 AND 5;
>>>>>>> Stashed changes
