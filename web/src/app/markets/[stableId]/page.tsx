import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ItemSlot } from "@/components/item-slot";
import { PriceChart } from "@/components/price-chart";
import { SaveMarket } from "@/components/save-market";
import { itemHref, keys, variantName } from "@/lib/format";
import { marketDetail } from "@/lib/market-repository";
import { priceSteps } from "@/lib/price-series";
import { formatSnapshotDate } from "@/lib/snapshot-date";

type Props = { params: Promise<{ stableId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const market = await marketDetail(decodeURIComponent((await params).stableId));
  return { title: market?.itemName ?? "Market not found" };
}

const price = (value: number | undefined) => value == null ? "—" : keys(value);

export default async function MarketPage({ params }: Props) {
  const market = await marketDetail(decodeURIComponent((await params).stableId));
  if (!market) notFound();

  const { currentPrice, history } = market;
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
          <p className="all-link"><Link href={itemHref(market.itemName)}>Compare every {market.itemName} price</Link></p>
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
