"use client";

import { useState } from "react";

import { toggleSavedMarket, useWatchlist } from "@/lib/watchlist-store";

export function SaveMarket({ stableId }: { stableId: string }) {
  const saved = useWatchlist().some(market => market.stableId === stableId);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="save-market">
      <button type="button" className="secondary-button" aria-pressed={saved} onClick={() => setError(toggleSavedMarket(stableId))}>
        {saved ? "Saved to watchlist" : "Save to watchlist"}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
