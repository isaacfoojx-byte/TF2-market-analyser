export const WATCHLIST_LIMIT = 30;

export function isMarketId(value: unknown): value is string {
  return typeof value === "string" && value.length <= 160 && /^tf2:(unusual|community):[a-z0-9:_-]+$/i.test(value);
}

export function isPriceTarget(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}
