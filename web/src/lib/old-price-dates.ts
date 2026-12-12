import dates from "@/lib/old-price-dates.json";

// Built by database/export_old_price_dates.py from the first dated snapshots.
const known = dates as unknown as Record<string, [number, string] | undefined>;

/** When an undated earlier price was set, if it was already old when dates were first saved. */
export function oldPriceDate(stableId: string, priceKeys: number): string | null {
  const entry = known[stableId.replace(/^tf2:/, "").replace(/:tradable:craftable$/, "")];
  // A different price means it changed since, so the recorded date is not its own.
  return entry && Math.abs(entry[0] - priceKeys) <= priceKeys * 0.005 ? entry[1] : null;
}
