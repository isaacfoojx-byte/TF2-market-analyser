export type Dataset = "unusual" | "community";
export type CurrentPrice = { collectedAt: string; priceKeys: number; priceRef: number };
export type MarketSummary = CurrentPrice & { stableId: string; dataset: Dataset; itemName: string; effectName: string | null; quality: string | null; craftable: boolean | null };
export type HistoryPoint = { collectedAt: string; priceKeys: number; priceRef: number; keyPriceRef: number | null; sourceUpdatedAt: string | null; qualityFlags: string | null };
export type MarketDetail = { stableId: string; dataset: Dataset; itemName: string; effectName: string | null; quality: string | null; craftable: boolean | null; firstSeenAt: string; lastSeenAt: string; currentPrice: CurrentPrice | null; history: HistoryPoint[] };
export type WatchlistQuote = Pick<MarketDetail, "stableId" | "itemName" | "effectName" | "quality" | "craftable" | "currentPrice"> & { lastChangedAt: string | null };
