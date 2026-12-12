export type Dataset = "unusual" | "community";
export type CurrentPrice = { collectedAt: string; priceKeys: number; priceRef: number };
export type MarketSummary = CurrentPrice & { stableId: string; dataset: Dataset; itemName: string; effectName: string | null; quality: string | null; craftable: boolean | null; imageUrl: string | null };
export type HistoryPoint = { collectedAt: string; priceKeys: number; priceRef: number; keyPriceRef: number | null; sourceUpdatedAt: string | null; qualityFlags: string | null };
export type MarketDetail = { stableId: string; dataset: Dataset; itemName: string; effectName: string | null; quality: string | null; craftable: boolean | null; firstSeenAt: string; lastSeenAt: string; currentPrice: CurrentPrice | null; history: HistoryPoint[]; imageUrl: string | null };
export type WatchlistQuote = Pick<MarketDetail, "stableId" | "itemName" | "effectName" | "quality" | "craftable" | "currentPrice" | "imageUrl"> & { lastChangedAt: string | null };
export type MarketSort = "name" | "price-desc" | "price-asc";
export type SearchOptions = { query?: string; variant?: string; sort?: string; page?: number; limit?: number };
export type MarketPage = { markets: MarketSummary[]; total: number; page: number; pages: number };
/** `priceSetAt` is when backpack.tf last set the price, if it says. */
export type Mover = MarketSummary & { priorKeys: number; priorSetAt: string | null };
export type Movers = { rising: Mover[]; falling: Mover[]; repriced: Mover[]; days: number };
export type ItemMarket = MarketSummary & { priceSetAt: string | null };
export type Suggestions = {
  items: { name: string; count: number; imageUrl: string | null }[];
  effects: { name: string; count: number }[];
  markets: MarketSummary[];
};
