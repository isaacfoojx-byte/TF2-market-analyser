export const keys = (value: number) => `${value.toLocaleString("en-GB", { maximumFractionDigits: 2 })} keys`;

export function variantName(market: { effectName: string | null; quality: string | null; craftable: boolean | null }): string {
  return market.effectName ?? `${market.quality ?? "Unknown"}${market.craftable === false ? ", non-craftable" : ""}`;
}
