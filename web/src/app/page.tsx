import Link from "next/link";
import {isMarketSort,latestSnapshotStatuses,marketVariants,searchMarkets} from "@/lib/market-repository";
import {formatSnapshotDate} from "@/lib/snapshot-date";
import type {Dataset} from "@/lib/types";
const price=(v:number)=>`${v.toLocaleString(undefined,{maximumFractionDigits:2})} keys`;
const snapshotTimeLabel = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
});
const feeds = [["unusual", "Unusual"], ["community", "Community"]] as const;
export default async function Home({searchParams}:{searchParams:Promise<{q?:string;dataset?:string;variant?:string;sort?:string;page?:string}>}){
 const p=await searchParams,dataset:Dataset=p.dataset==="community"?"community":"unusual",q=p.q?.trim()??"";
 const [variants, snapshots] = await Promise.all([marketVariants(dataset), latestSnapshotStatuses()]);
 const variant = p.variant && variants.includes(p.variant) ? p.variant : "";
 const sort = isMarketSort(p.sort) ? p.sort : "name";
 const { markets, total, page, pages } = await searchMarkets(dataset, { query: q, variant, sort, page: Number(p.page) });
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
 <section className="results" id="results"><div className="section-title"><div><p className="eyebrow">{q?"SEARCH RESULTS":"LATEST SNAPSHOT"}</p><h2>{q?`Matches for “${q}”`:dataset==="unusual"?"Unusual markets":"Community prices"}</h2></div><span>{total.toLocaleString("en-GB")} {total === 1 ? "market" : "markets"}</span></div>
 {markets.length?<div className="list">{markets.map(m=><Link className="row" href={`/markets/${encodeURIComponent(m.stableId)}`} key={m.stableId}><span><strong>{m.itemName}</strong><small>{m.effectName??`${m.quality??"Unknown"}${m.craftable===false?" · Non-craftable":""}`}</small></span><time dateTime={m.collectedAt}>{formatSnapshotDate(m.collectedAt)}</time><b>{price(m.priceKeys)}</b><em>↗</em></Link>)}</div>:<div className="empty">No markets matched. Try fewer words or clear the {variantName.toLowerCase()} filter.</div>}
 {pages > 1 && <nav className="pager" aria-label="Result pages">
   {page > 1 ? <Link href={pageHref(page - 1)}>← Previous</Link> : <i>← Previous</i>}
   <span>Page {page.toLocaleString("en-GB")} of {pages.toLocaleString("en-GB")}</span>
   {page < pages ? <Link href={pageHref(page + 1)}>Next →</Link> : <i>Next →</i>}
 </nav>}</section></main>;
}
