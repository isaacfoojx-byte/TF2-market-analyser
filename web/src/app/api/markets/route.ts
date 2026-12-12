import { NextRequest } from "next/server";

import { searchMarkets } from "@/lib/market-repository";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const dataset = params.get("dataset") ?? "unusual";
  const query = params.get("q") ?? "";
  const limit = Number(params.get("limit") ?? 30);
  try {
    const { markets, total, page, pages } = await searchMarkets(dataset, {
      query,
      variant: params.get("variant") ?? undefined,
      sort: params.get("sort") ?? undefined,
      page: Number(params.get("page") ?? 1),
      limit: Number.isFinite(limit) ? limit : 30,
    });
    return Response.json({ data: markets, meta: { dataset, query, count: markets.length, total, page, pages } });
  } catch (error) {
    if (error instanceof RangeError) return Response.json({ error: error.message }, { status: 400 });
    return Response.json({ error: "Market data is unavailable." }, { status: 503 });
  }
}
