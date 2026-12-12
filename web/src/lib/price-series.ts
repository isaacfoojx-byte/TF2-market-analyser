import { snapshotTime } from "@/lib/snapshot-date";
import type { HistoryPoint } from "@/lib/types";

export type PriceStep = { collectedAt: string; time: number; priceKeys: number };

// Prices are shown to two decimals, so smaller float differences are not changes.
const shown = (value: number) => value.toFixed(2);

/**
 * Reduces a history to the first price and each later change. The hosted database
 * stores only changes while local SQLite stores every snapshot; both give the
 * same steps here.
 */
export function priceSteps(history: HistoryPoint[]): PriceStep[] {
  const sorted = history
    .map(({ collectedAt, priceKeys }) => ({ collectedAt, priceKeys, time: snapshotTime(collectedAt) }))
    .filter(({ time }) => Number.isFinite(time))
    .sort((left, right) => left.time - right.time);
  return sorted.filter((point, index) => index === 0 || shown(point.priceKeys) !== shown(sorted[index - 1].priceKeys));
}

/** Round axis values (1, 2, 2.5 or 5 times a power of ten) that enclose the data. */
export function axisTicks(min: number, max: number, count = 4): number[] {
  const spread = max - min || Math.max(max * 0.1, 1);
  const rough = spread / count;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = magnitude * ([1, 2, 2.5, 5, 10].find(factor => factor * magnitude >= rough) ?? 10);
  let low = Math.floor(min / step) * step;
  if (low === min && low > 0) low -= step;
  let high = Math.ceil(max / step) * step;
  if (high === max) high += step;
  const ticks: number[] = [];
  for (let value = Math.max(low, 0); value <= high + step / 2; value += step) ticks.push(Number(value.toPrecision(12)));
  return ticks;
}
