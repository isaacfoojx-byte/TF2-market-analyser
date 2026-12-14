import Link from "next/link";
<<<<<<< Updated upstream
import { Suspense } from "react";

import { ItemSlot } from "@/components/item-slot";
import { Movers } from "@/components/movers";
import { keys, variantName } from "@/lib/format";
import { isMarketSort, latestSnapshotStatuses, marketVariants, searchMarkets } from "@/lib/market-repository";
import { formatSnapshotDate } from "@/lib/snapshot-date";
import type { Dataset } from "@/lib/types";

const snapshotTimeLabel = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const feeds = [["unusual", "Unusual"], ["community", "Community"]] as const;

type Params = { q?: string; dataset?: string; variant?: string; sort?: string; page?: string };

export default async function Home({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const dataset: Dataset = params.dataset === "community" ? "community" : "unusual";
  const q = params.q?.trim() ?? "";
  const [variants, snapshots] = await Promise.all([marketVariants(dataset), latestSnapshotStatuses()]);
  const variant = params.variant && variants.includes(params.variant) ? params.variant : "";
  const sort = isMarketSort(params.sort) ? params.sort : "name";
  const { markets, total, page, pages } = await searchMarkets(dataset, { query: q, variant, sort, page: Number(params.page) });
  const filterName = dataset === "unusual" ? "Effect" : "Quality";
  const browsing = !q && !variant && sort === "name" && page === 1;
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

      {browsing && latest !== undefined && Number.isFinite(latest) && (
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

      <section className="results" id="results">
        <div className="section-title">
          <h2>{q ? `Matches for “${q}”` : dataset === "unusual" ? "All Unusual markets" : "All community prices"}</h2>
          <span>{total.toLocaleString("en-GB")} {total === 1 ? "market" : "markets"}</span>
        </div>
        {markets.length ? (
          <div className="list">{markets.map(market => (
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
        {pages > 1 && (
          <nav className="pager" aria-label="Result pages">
            {page > 1 ? <Link href={pageHref(page - 1)}>Previous</Link> : <i>Previous</i>}
            <span>Page {page.toLocaleString("en-GB")} of {pages.toLocaleString("en-GB")}</span>
            {page < pages ? <Link href={pageHref(page + 1)}>Next</Link> : <i>Next</i>}
          </nav>
        )}
      </section>
    </main>
  );
=======
import {biggestPriceIncreases,isMarketSort,latestSnapshotStatuses,marketVariants,searchMarkets} from "@/lib/market-repository";
import {formatSnapshotDate} from "@/lib/snapshot-date";
import type {Dataset} from "@/lib/types";
const price=(v:number)=>`${v.toLocaleString(undefined,{maximumFractionDigits:2})} keys`;
const snapshotTimeLabel = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
});
const feeds = [["unusual", "Unusual"], ["community", "Community"]] as const;
export default async function Home({searchParams}:{searchParams:Promise<{q?:string;dataset?:string;variant?:string;sort?:string;page?:string;browse?:string}>}){
 const p=await searchParams,dataset:Dataset=p.dataset==="community"?"community":"unusual",q=p.q?.trim()??"";
 const [variants, snapshots] = await Promise.all([marketVariants(dataset), latestSnapshotStatuses()]);
 const variant = p.variant && variants.includes(p.variant) ? p.variant : "";
 const sort = isMarketSort(p.sort) ? p.sort : "name";
 const browsing = Boolean(q || variant || p.sort || p.page || p.browse === "1");
 const { markets, total, page, pages } = browsing
   ? await searchMarkets(dataset, { query: q, variant, sort, page: Number(p.page) })
   : { markets: [], total: 0, page: 1, pages: 1 };
 const movers = browsing ? [] : await biggestPriceIncreases(dataset);
 const variantName = dataset === "unusual" ? "Effect" : "Quality";
 const pageHref = (target: number) => `/?${new URLSearchParams({ dataset, q, variant, sort, page: String(target) })}#results`;
 return <main><section className="hero"><div><p className="eyebrow">MARKET WORKBENCH</p><h1>Find a market.<br/>Read its history.</h1><p>Browse exact Unusual combinations or community variants from the latest validated snapshot.</p></div>
 <aside className="snapshot-status" aria-label="Last successful snapshots">
   <strong>Last successful snapshots</strong>
   <dl>{feeds.map(([feed, label]) => {
     const snapshot = snapshots.get(feed);
     return <div key={feed}>
       <dt>{label}</dt>
       <dd>{snapshot && Number.isFinite(snapshot.time) ? <><time dateTime={snapshot.timestamp}>{snapshotTimeLabel.format(snapshot.time)} UTC</time>{snapshot.stale && <strong className="snapshot-stale">Stale</strong>}</> : "No snapshot available"}</dd>
     </div>;
   })}</dl>
 </aside></section>
 <form className="search"><label htmlFor="q">Item or effect</label><div><input key={q} id="q" name="q" defaultValue={q} placeholder="Try Team Captain or Burning Flames"/><select key={dataset} name="dataset" aria-label="Dataset" defaultValue={dataset}><option value="unusual">Unusual markets</option><option value="community">Community prices</option></select><button>Search</button></div>
   <div className="refine">
     <label>{variantName}<select key={`${dataset}-${variant}`} name="variant" defaultValue={variant}><option value="">Any {variantName.toLowerCase()}</option>{variants.map(v => <option key={v}>{v}</option>)}</select></label>
     <label>Sort by<select key={sort} name="sort" defaultValue={sort}><option value="name">Name, A to Z</option><option value="price-desc">Price, high to low</option><option value="price-asc">Price, low to high</option></select></label>
   </div></form>
 {!browsing && <section className="results price-movers" id="results" aria-labelledby="price-movers">
   <div className="section-title"><div><h2 id="price-movers">Biggest price increases</h2>
     <p>Latest guide price versus the previous recorded price in keys. One variant per item.</p></div>
     <Link href={`/?dataset=${dataset}&browse=1#results`}>Browse all markets</Link>
   </div>
   <nav className="pager" aria-label="Price increase feeds">
     <Link href="/?dataset=unusual#results" aria-current={dataset === "unusual" ? "page" : undefined}>Unusual</Link>
     <Link href="/?dataset=community#results" aria-current={dataset === "community" ? "page" : undefined}>Community</Link>
   </nav>
   {movers.length ? <div className="list">{movers.map(m => (
     <Link className="row" href={`/markets/${encodeURIComponent(m.stableId)}`} key={m.stableId}>
       <span><strong>{m.itemName}</strong><small>{m.effectName ?? `${m.quality ?? "Unknown"}${m.craftable === false ? " · Non-craftable" : ""}`}</small></span>
       <span><small>{price(m.previousKeys)} → {price(m.priceKeys)}</small><small><time dateTime={m.previousAt}>{formatSnapshotDate(m.previousAt)}</time> → <time dateTime={m.collectedAt}>{formatSnapshotDate(m.collectedAt)}</time></small></span>
       <b className="target-met">+{price(m.increaseKeys)}</b><em>↗</em>
     </Link>
   ))}</div> : <div className="empty">No comparable price increases in the latest snapshot.</div>}
 </section>}
 {browsing && <section className="results" id="results"><div className="section-title"><div><p className="eyebrow">{q?"SEARCH RESULTS":"LATEST SNAPSHOT"}</p><h2>{q?`Matches for “${q}”`:dataset==="unusual"?"Unusual markets":"Community prices"}</h2></div><span>{total.toLocaleString("en-GB")} {total === 1 ? "market" : "markets"}</span></div>
 {markets.length?<div className="list">{markets.map(m=><Link className="row" href={`/markets/${encodeURIComponent(m.stableId)}`} key={m.stableId}><span><strong>{m.itemName}</strong><small>{m.effectName??`${m.quality??"Unknown"}${m.craftable===false?" · Non-craftable":""}`}</small></span><time dateTime={m.collectedAt}>{formatSnapshotDate(m.collectedAt)}</time><b>{price(m.priceKeys)}</b><em>↗</em></Link>)}</div>:<div className="empty">No markets matched. Try fewer words or clear the {variantName.toLowerCase()} filter.</div>}
 {pages > 1 && <nav className="pager" aria-label="Result pages">
   {page > 1 ? <Link href={pageHref(page - 1)}>← Previous</Link> : <i>← Previous</i>}
   <span>Page {page.toLocaleString("en-GB")} of {pages.toLocaleString("en-GB")}</span>
   {page < pages ? <Link href={pageHref(page + 1)}>Next →</Link> : <i>Next →</i>}
 </nav>}</section>}</main>;
>>>>>>> Stashed changes
}
