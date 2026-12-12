import { NextRequest } from "next/server";

import { searchSuggestions } from "@/lib/market-repository";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  try {
    const suggestions = await searchSuggestions(params.get("dataset") ?? "unusual", params.get("q") ?? "");
    return Response.json(suggestions, { headers: { "Cache-Control": "public, max-age=300" } });
  } catch (error) {
    if (error instanceof RangeError) return Response.json({ error: error.message }, { status: 400 });
    return Response.json({ error: "Suggestions are unavailable." }, { status: 503 });
  }
}
