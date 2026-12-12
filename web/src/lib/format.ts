export const keys = (value: number) => `${value.toLocaleString("en-GB", { maximumFractionDigits: 2 })} keys`;

export function variantName(market: { effectName: string | null; quality: string | null; craftable: boolean | null }): string {
  return market.effectName ?? `${market.quality ?? "Unknown"}${market.craftable === false ? ", non-craftable" : ""}`;
}

export const itemHref = (name: string) => `/item?${new URLSearchParams({ name })}`;

/** "Nov 2014", or null when the date is unknown. */
export function monthAndYear(value: string | null): string | null {
  const time = value ? Date.parse(value) : NaN;
  return Number.isNaN(time) ? null : new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }).format(time);
}
