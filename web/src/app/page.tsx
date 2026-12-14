import Link from "next/link";
import { Suspense } from "react";

import { ItemSlot } from "@/components/item-slot";
import { Movers } from "@/components/movers";
import { keys, variantName } from "@/lib/format";
import { isMarketSort, latestSnapshotStatuses, marketVariants, searchMarkets } from "@/lib/market-repository";
import { formatSnapshotDate } from "@/lib/snapshot-date";
import type { Dataset } from "@/lib/types";

const snapshotTimeLabel = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const feeds = [["unusual", "Unusual"], ["community", "Community"]] as const;

type Params = { q?: string; dataset?: string; variant?: string; sort?: string; page?: string; browse?: string };

export default async function Home({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const dataset: Dataset = params.dataset === "community" ? "community" : "unusual";
  const q = params.q?.trim() ?? "";
  const [variants, snapshots] = await Promise.all([marketVariants(dataset), latestSnapshotStatuses()]);
  const variant = params.variant && variants.includes(params.variant) ? params.variant : "";
  const sort = isMarketSort(params.sort) ? params.sort : "name";
  const filterName = dataset === "unusual" ? "Effect" : "Quality";
  const showResults = Boolean(q || variant || sort !== "name" || params.page || params.browse === "1");
  const results = showResults
    ? await searchMarkets(dataset, { query: q, variant, sort, page: Number(params.page) })
    : null;
  const latest = snapshots.get(dataset)?.time;
  const pageHref = (target: number) => `/?${new URLSearchParams({ dataset, q, variant, sort, page: String(target) })}#results`;

  return (
    <main>
      <section className="hero">
        <div>
          <h1>What is your hat worth?</h1>
          <p>Daily guide prices and history for Unusuals and community items.</p>
        </div>
        <aside className="snapshot-status" aria-label="Last successful snapshots">
          <strong>Prices updated</strong>
          <dl>{feeds.map(([feed, label]) => {
            const snapshot = snapshots.get(feed);
            return (
              <div key={feed}>
                <dt>{label}</dt>
                <dd>{snapshot && Number.isFinite(snapshot.time) ? <><time dateTime={snapshot.timestamp}>{snapshotTimeLabel.format(snapshot.time)} UTC</time>{snapshot.stale && <strong className="snapshot-stale">Stale</strong>}</> : "No snapshot available"}</dd>
              </div>
            );
          })}</dl>
        </aside>
      </section>

      <form className="search">
        <input type="hidden" name="browse" value="1" />
        <div className="search-main">
          <label htmlFor="q">Item or effect</label>
          <input key={q} id="q" name="q" defaultValue={q} placeholder="Try Team Captain or Burning Flames" />
          <select key={dataset} name="dataset" aria-label="Dataset" defaultValue={dataset}>
            <option value="unusual">Unusual markets</option>
            <option value="community">Community prices</option>
          </select>
          <button className="button">Search</button>
        </div>
        <div className="refine">
          <label>{filterName}<select key={`${dataset}-${variant}`} name="variant" defaultValue={variant}><option value="">Any {filterName.toLowerCase()}</option>{variants.map(v => <option key={v}>{v}</option>)}</select></label>
          <label>Sort by<select key={sort} name="sort" defaultValue={sort}><option value="name">Name, A to Z</option><option value="price-desc">Price, high to low</option><option value="price-asc">Price, low to high</option></select></label>
        </div>
      </form>
      {showResults
        ? <Link className="secondary-button browse-markets" href={dataset === "unusual" ? "/" : "/?dataset=community"}>← Back to price highlights</Link>
        : <Link className="secondary-button browse-markets" href={`/?dataset=${dataset}&browse=1#results`}>Browse all markets</Link>}

      {!showResults && latest !== undefined && Number.isFinite(latest) && (
        <section className="movers" aria-labelledby="movers-title">
          <div className="section-title">
            <h2 id="movers-title">Biggest price changes</h2>
            <nav className="tabs" aria-label="Market type">
              {feeds.map(([feed, label]) => <Link key={feed} href={`/?dataset=${feed}`} aria-current={feed === dataset ? "page" : undefined}>{label}</Link>)}
            </nav>
          </div>
          <Suspense key={dataset} fallback={<p className="empty" role="status">Counting price changes…</p>}>
            <Movers dataset={dataset} latest={latest} />
          </Suspense>
        </section>
      )}

      {results && <section className="results" id="results">
        <div className="section-title">
          <h2>{q ? `Matches for “${q}”` : dataset === "unusual" ? "All Unusual markets" : "All community prices"}</h2>
          <span>{results.total.toLocaleString("en-GB")} {results.total === 1 ? "market" : "markets"}</span>
        </div>
        {results.markets.length ? (
          <div className="list">{results.markets.map(market => (
            <Link className="row" href={`/markets/${encodeURIComponent(market.stableId)}`} key={market.stableId}>
              <ItemSlot src={market.imageUrl} quality={market.quality} />
              <span className="row-name">
                <strong>{market.itemName}</strong>
                <small className="variant" data-quality={market.quality?.toLowerCase() ?? "unusual"}>{variantName(market)}</small>
              </span>
              <time dateTime={market.collectedAt}>{formatSnapshotDate(market.collectedAt)}</time>
              <b>{keys(market.priceKeys)}</b>
            </Link>
          ))}</div>
        ) : <div className="empty">No markets matched. Try fewer words or clear the {filterName.toLowerCase()} filter.</div>}
        {results.pages > 1 && (
          <nav className="pager" aria-label="Result pages">
            {results.page > 1 ? <Link href={pageHref(results.page - 1)}>Previous</Link> : <i>Previous</i>}
            <span>Page {results.page.toLocaleString("en-GB")} of {results.pages.toLocaleString("en-GB")}</span>
            {results.page < results.pages ? <Link href={pageHref(results.page + 1)}>Next</Link> : <i>Next</i>}
          </nav>
        )}
      </section>}
    </main>
  );
}
