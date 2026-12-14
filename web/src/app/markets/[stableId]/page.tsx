import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ItemSlot } from "@/components/item-slot";
import { PriceChart } from "@/components/price-chart";
import { SaveMarket } from "@/components/save-market";
import { keys, variantName } from "@/lib/format";
import { latestListingSnapshot, marketDetail, marketGuideSignals } from "@/lib/market-repository";
import listingPilot from "@/lib/listing-pilot.json";
import { priceSteps } from "@/lib/price-series";
import { formatSnapshotDate } from "@/lib/snapshot-date";

type Props = { params: Promise<{ stableId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const market = await marketDetail(decodeURIComponent((await params).stableId));
  return { title: market?.itemName ?? "Market not found" };
}

const price = (value: number | undefined) => value == null ? "—" : keys(value);
const listingDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export default async function MarketPage({ params }: Props) {
  const market = await marketDetail(decodeURIComponent((await params).stableId));
  if (!market) notFound();

  const { currentPrice, history } = market;
  const hasListings = listingPilot.includes(market.stableId);
  const [signals, listing] = await Promise.all([
    marketGuideSignals(market).catch(() => null),
    hasListings ? latestListingSnapshot(market.stableId).catch(() => null) : null,
  ]);
  const estimate = signals?.estimate;
  const trust = signals?.trust;
  const first = history[0];
  const latest = currentPrice ?? history.at(-1);
  const changes = Math.max(priceSteps(history).length - 1, 0);
  const movement = first && latest ? (latest.priceKeys - first.priceKeys) / first.priceKeys * 100 : null;

  return (
    <main>
      <Link href="/" className="back">← Back to search</Link>
      <section className="detail">
        <ItemSlot src={market.imageUrl} quality={market.quality} size="large" />
        <div className="detail-name">
          <h1>{market.itemName}</h1>
          <p className="variant" data-quality={market.quality?.toLowerCase() ?? "unusual"}>{market.effectName ? `Unusual, ${market.effectName} effect` : variantName(market)}</p>
          <SaveMarket stableId={market.stableId} />
        </div>
        <aside className="current">
          <small>Latest guide price</small>
          <strong>{price(currentPrice?.priceKeys)}</strong>
          {currentPrice ? (
            <span><time dateTime={currentPrice.collectedAt}>{formatSnapshotDate(currentPrice.collectedAt)}</time></span>
          ) : <span>No price in the current snapshot</span>}
        </aside>
      </section>

      <section className="guide-analysis" aria-labelledby="guide-analysis-title">
        <h2 id="guide-analysis-title">Guide analysis</h2>
        <div className="metrics guide-metrics">
          <article aria-label="Fair-value estimate">
            <small>Fair-value estimate</small>
            {estimate ? <>
              <strong>{keys(estimate.estimatedKeys)}</strong>
              <span>Guide price is {Math.abs(estimate.differencePct).toFixed(1)}% {estimate.differencePct < 0 ? "below" : "above"} the estimate.</span>
              <span>Based on {estimate.otherEffects} other effects for this item and {estimate.otherItems} other items with this effect.</span>
            </> : <span>{market.dataset !== "unusual" ? "The estimate is available for Unusuals only."
              : signals ? "Too few comparable guide prices for an estimate." : "Estimate unavailable for this snapshot."}</span>}
          </article>
          <article aria-label="Guide trust score">
            <small>Guide trust score</small>
            {trust ? <>
              <strong>{trust.score}/100 · {trust.label}</strong>
              <span>The source quote was {trust.ageDays} {trust.ageDays === 1 ? "day" : "days"} old when this snapshot was collected.</span>
              <span>{trust.datedPeers ? `${trust.newerPeers} of ${trust.datedPeers} comparable items with known dates had newer quotes.`
                : "Comparable guide update dates are unavailable."}</span>
              {trust.typicalDays !== null && <span>Typical time between recorded updates: {trust.typicalDays} days.</span>}
            </> : <span>{signals ? "Unknown. This quote has no valid source update date." : "Score unavailable for this snapshot."}</span>}
          </article>
        </div>
        <p className="section-note">The estimate uses comparable guide prices. The trust score measures guide freshness at the snapshot date.</p>
      </section>

      {hasListings && <section className="listing-analysis" aria-labelledby="listings-title">
        <h2 id="listings-title">backpack.tf listings</h2>
        {listing ? <>
          <p className="section-note">
            Snapshot <time dateTime={listing.observedAt}>{listingDate.format(new Date(listing.observedAt))} UTC</time>
            {listing.stale && " · Snapshot is over 48 hours old"}
          </p>
          <div className="metrics listing-metrics">
            <article aria-label="Best buy order">
              <small>Best buy order</small>
              <strong>{listing.bestBid === null ? "No buy orders" : keys(listing.bestBid)}</strong>
            </article>
            <article aria-label="Lowest asking price">
              <small>Lowest asking price</small>
              <strong>{listing.bestAsk === null ? "No sell listings" : keys(listing.bestAsk)}</strong>
            </article>
            <article aria-label="Guide-price gap">
              <small>Guide-price gap</small>
              <strong>{listing.guideGap === null ? "Unavailable" : Math.abs(listing.guideGap) < 0.005
                ? "At guide price" : `${keys(Math.abs(listing.guideGap))} ${listing.guideGap > 0 ? "above" : "below"}`}</strong>
              <span>Compared with the {keys(listing.guideKeys)} guide quote from <time dateTime={listing.guideSnapshotAt}>{formatSnapshotDate(listing.guideSnapshotAt)}</time>.</span>
            </article>
          </div>
          <p className="section-note">These are advertised buy and sell prices.</p>
        </> : <p className="section-note">No classifieds snapshot is available yet.</p>}
      </section>}

      <section className="metrics">
        <article><small>Price changes</small><strong>{changes}</strong><span>since first recorded</span></article>
        <article>
          <small>Full-period movement</small>
          <strong className={movement != null && movement < 0 ? "down" : "up"}>
            {movement == null ? "—" : `${movement >= 0 ? "+" : ""}${movement.toFixed(1)}%`}
          </strong>
          <span>first to latest</span>
        </article>
        <article><small>First recorded</small><strong>{formatSnapshotDate(market.firstSeenAt)}</strong><span>{price(first?.priceKeys)}</span></article>
      </section>

      <section className="chart-panel">
        <div className="section-title">
          <h2>Price history in keys</h2>
          <span>Hover or tap to read a price</span>
        </div>
        <PriceChart points={history} asOf={currentPrice?.collectedAt} />
      </section>
      <section className="note">
        <strong>How to read this</strong>
        <p>These are community guide prices captured by the daily pipeline. They are historical reference points, not completed sale prices.</p>
      </section>
    </main>
  );
}
