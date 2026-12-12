import { NextRequest } from "next/server";

import { watchlistQuotes } from "@/lib/market-repository";
import { isMarketId, WATCHLIST_LIMIT } from "@/lib/watchlist-rules";

export async function GET(request: NextRequest) {
  const requested = request.nextUrl.searchParams.getAll("id");
  if (requested.length > WATCHLIST_LIMIT || !requested.every(isMarketId)) {
    return Response.json({ error: "Invalid watchlist request." }, { status: 400 });
  }
  try {
    const data = await watchlistQuotes([...new Set(requested)]);
    return Response.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Watchlist prices are unavailable." }, { status: 503 });
  }
}
