# Market analytics backend

The commands below use the existing PostgreSQL database through `DATABASE_URL`.
They print JSON for a site or reporting job to consume. The guide and listing
history commands use read-only transactions.

## Guide estimates and trust

```powershell
python -m database.market_analytics guide 'tf2:unusual:378:30:tradable:craftable'
```

The Unusual estimate fits additive item and effect terms on log guide prices from
one snapshot. That makes the item and effect contributions multiplicative on the
key-price scale. Entire item/effect pairs are held out together when estimating
their guide benchmark. An estimate requires at least three other effects on the
item and three other items with the effect in its training fold. The output
includes the signed percentage difference, the fitted effect multiplier relative
to the model baseline, and both support counts. An unsupported combination returns
null. These estimates describe comparable guide prices and have no transaction
data behind them. Class and effect generation are candidates for a later version
once their metadata coverage is verified.

The trust score uses the source price's age when the feed was collected, the
item's typical interval between recorded guide updates when enough history is
available, and recent updates among dated peers. Unusual peers share the effect.
Community peers share the quality. Missing or future source dates produce an
unknown result. The score is a heuristic for reviewing a guide quote. The feed
snapshot timestamp remains available alongside it to assess ingestion freshness.

## Classifieds pilot

Initialize the table once with a database role authorized to create tables.
Use a backpack.tf user token in `BACKPACK_TF_LISTINGS_TOKEN` for capture. The
existing guide API key is a separate credential.

```powershell
python -m database.market_analytics init-listings
python -m database.market_analytics capture-listings 'tf2:unusual:378:30:tradable:craftable'
python -m database.market_analytics listings 'tf2:unusual:378:30:tradable:craftable'
```

The **Capture backpack.tf classifieds** workflow collects Blizzardy Storm Team
Captain and the craftable Tour of Duty Ticket daily at 02:29 UTC. Set
`BACKPACK_TF_LISTINGS_TOKEN` as a GitHub Actions repository secret, then run
the workflow manually for the first capture. Its `initialize_only` option
creates the table without contacting backpack.tf. The
collector makes one request per market and reports HTTP 429 without retrying.
The listing timestamp is the provider's snapshot time. Repeated reads of the
same provider snapshot preserve the original record. The table stores observed
bid and ask counts and prices, the conversion rate, and the guide snapshot used
for comparison. It stores aggregate values only. A missing listing array fails
capture, while an explicit empty array records zero orders. The bid and ask are
advertised offers, so neither the spread nor the guide gap measures completed trades.

The provider's [Developer Centre](https://next.backpack.tf/developer) documents
the current listing APIs. The pilot uses the per-SKU snapshot endpoint discussed
in the [backpack.tf forum](https://forums.backpack.tf/topic/86551-classifiedslistingssnapshot/).
Live capture and provider limits should be verified with the project's token
before enabling a daily job.
