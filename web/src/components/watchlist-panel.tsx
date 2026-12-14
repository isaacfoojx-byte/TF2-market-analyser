"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

import { ItemSlot } from "@/components/item-slot";
import { keys as showPrice } from "@/lib/format";
import { formatSnapshotDate } from "@/lib/snapshot-date";
import type { WatchlistQuote } from "@/lib/types";
import { isPriceTarget } from "@/lib/watchlist-rules";
import { removeSavedMarket, savePriceTarget, useWatchlist, type SavedMarket } from "@/lib/watchlist-store";

function WatchlistMarket({ saved, quote }: { saved: SavedMarket; quote: WatchlistQuote | undefined }) {
  const [error, setError] = useState<string | null>(null);
  const price = quote?.currentPrice;
  const target = saved.targetKeys;
  const targetMet = price && target !== null && Number(price.priceKeys.toFixed(2)) <= target;
  const title = quote ? [quote.itemName, quote.effectName ?? quote.quality].filter(Boolean).join(" · ") : "Unavailable market";

  function updateTarget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("target");
    const parsed = value === "" ? null : Number(value);
    if (parsed !== null && !isPriceTarget(parsed)) {
      setError("Enter a positive target price in keys.");
      return;
    }
    setError(savePriceTarget(saved.stableId, parsed));
  }

  return (
    <article className="watchlist-market" aria-label={title}>
      <div className="watchlist-heading">
        <ItemSlot src={quote?.imageUrl ?? null} quality={quote?.quality ?? null} />
        <h2>{quote ? <Link href={`/markets/${encodeURIComponent(saved.stableId)}`}>{title}</Link> : title}</h2>
        <button type="button" className="text-button" onClick={() => setError(removeSavedMarket(saved.stableId))}>Remove</button>
      </div>
      {!quote && <p className="id">{saved.stableId}</p>}
      <dl className="watchlist-prices">
        <div><dt>Latest guide price</dt><dd>{price ? showPrice(price.priceKeys) : "Unavailable"}</dd></div>
        <div><dt>Confirmed</dt><dd>{price ? <time dateTime={price.collectedAt}>{formatSnapshotDate(price.collectedAt)}</time> : "—"}</dd></div>
        <div><dt>Last price change</dt><dd>{quote?.lastChangedAt ? <time dateTime={quote.lastChangedAt}>{formatSnapshotDate(quote.lastChangedAt)}</time> : "—"}</dd></div>
      </dl>
      <form className="price-target" onSubmit={updateTarget}>
        <label htmlFor={`target-${saved.stableId}`}>Target price in keys</label>
        <input key={target} id={`target-${saved.stableId}`} name="target" type="number" min="0.01" step="0.01" defaultValue={target ?? ""} />
        <button className="secondary-button" type="submit">Save target</button>
        {target !== null && (
          <button type="button" className="text-button" onClick={() => setError(savePriceTarget(saved.stableId, null))}>Clear target</button>
        )}
      </form>
      {price && target !== null && (
        <p role="status" className={targetMet ? "target-met" : "target-pending"}>
          {targetMet ? "Target met" : "Above target"} · {showPrice(target)}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </article>
  );
}

type QuoteResult = { query: string; revision: number; data?: WatchlistQuote[] };

export function WatchlistPanel() {
  const saved = useWatchlist();
  const query = new URLSearchParams(saved?.map(({ stableId }) => ["id", stableId])).toString();
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<QuoteResult>();

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/watchlist?${query}`, { signal: controller.signal });
        if (!response.ok) throw new Error("Watchlist request failed");
        const { data }: { data: WatchlistQuote[] } = await response.json();
        if (!controller.signal.aborted) setResult({ query, revision, data });
      } catch {
        if (!controller.signal.aborted) setResult({ query, revision });
      }
    }
    void load();
    return () => controller.abort();
  }, [query, revision]);

  if (saved === null) return <p role="status">Loading watchlist…</p>;

  if (!saved.length) {
    return <p className="empty">No saved markets yet. <Link href="/">Find a market</Link> to start.</p>;
  }

  const active = result?.query === query && result.revision === revision ? result : undefined;
  const quotes = new Map(active?.data?.map(quote => [quote.stableId, quote]));
  return (
    <section className="watchlist-items" aria-label="Saved markets">
      <button type="button" className="secondary-button" onClick={() => setRevision(value => value + 1)}>Refresh prices</button>
      {!active && <p role="status">Loading watchlist prices…</p>}
      {active && !active.data && <p role="alert">Watchlist prices are unavailable. Try refreshing.</p>}
      {active && saved.map(market => (
        <WatchlistMarket key={market.stableId} saved={market} quote={quotes.get(market.stableId)} />
      ))}
    </section>
  );
}
