import type { Metadata } from "next";

import { WatchlistPanel } from "@/components/watchlist-panel";

export const metadata: Metadata = { title: "Watchlist" };

export default function WatchlistPage() {
  return (
    <main>
      <h1>Watchlist</h1>
      <p className="watchlist-intro">Save markets on this browser. A target is met when the guide price reaches it or drops below it.</p>
      <WatchlistPanel />
    </main>
  );
}
