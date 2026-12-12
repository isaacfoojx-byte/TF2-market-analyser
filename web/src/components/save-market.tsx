"use client";

import { useState } from "react";

import { toggleSavedMarket, useWatchlist } from "@/lib/watchlist-store";

export function SaveMarket({ stableId }: { stableId: string }) {
  const markets = useWatchlist();
  const loading = markets === null;
  const saved = markets?.some(market => market.stableId === stableId);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="save-market">
      <button
        type="button"
        className="secondary-button"
        disabled={loading}
        aria-pressed={saved}
        onClick={() => setError(toggleSavedMarket(stableId))}
      >
        {loading ? "Loading watchlist…" : saved ? "Saved to watchlist" : "Save to watchlist"}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
