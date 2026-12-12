"use client";

import { useSyncExternalStore } from "react";

import { isMarketId, isPriceTarget, WATCHLIST_LIMIT } from "@/lib/watchlist-rules";

export type SavedMarket = { stableId: string; targetKeys: number | null };
const key = "tfanalytics.watchlist.v1";
const changed = "tfanalytics:watchlist-changed";
const empty: SavedMarket[] = [];
let previousValue: string | null | undefined;
let previousMarkets = empty;

function read(): SavedMarket[] {
  try {
    const stored = window.localStorage.getItem(key);
    if (stored === previousValue) return previousMarkets;
    previousValue = stored;
    previousMarkets = empty;
    if (!stored) return empty;

    const decoded: unknown = JSON.parse(stored);
    if (Array.isArray(decoded)) {
      const markets = new Map<string, SavedMarket>();
      for (const entry of decoded) {
        if (entry && isMarketId(entry.stableId) && !markets.has(entry.stableId)) {
          markets.set(entry.stableId, {
            stableId: entry.stableId,
            targetKeys: isPriceTarget(entry.targetKeys) ? entry.targetKeys : null,
          });
          if (markets.size === WATCHLIST_LIMIT) break;
        }
      }
      previousMarkets = [...markets.values()];
    }
  } catch {
    // Invalid or inaccessible storage is treated as an empty watchlist.
  }
  return previousMarkets;
}

function write(markets: SavedMarket[]): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(markets));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(changed));
  return true;
}

function subscribe(listener: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === key || event.key === null) listener();
  }
  window.addEventListener("storage", onStorage);
  window.addEventListener(changed, listener);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(changed, listener);
  };
}

export function useWatchlist() {
  return useSyncExternalStore<SavedMarket[] | null>(subscribe, read, () => null);
}

export function toggleSavedMarket(stableId: string): string | null {
  const markets = read();
  if (markets.some(market => market.stableId === stableId)) return removeSavedMarket(stableId);
  if (markets.length >= WATCHLIST_LIMIT) return `The watchlist is limited to ${WATCHLIST_LIMIT} markets.`;
  return write([...markets, { stableId, targetKeys: null }]) ? null : "The watchlist could not be saved in this browser.";
}

export function removeSavedMarket(stableId: string): string | null {
  return write(read().filter(market => market.stableId !== stableId)) ? null : "The market could not be removed.";
}

export function savePriceTarget(stableId: string, targetKeys: number | null): string | null {
  return write(read().map(market => market.stableId === stableId ? { ...market, targetKeys } : market))
    ? null : "The price target could not be saved.";
}
