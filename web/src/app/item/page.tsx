import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ItemSlot } from "@/components/item-slot";
import { keys, monthAndYear, variantName } from "@/lib/format";
import { itemMarkets } from "@/lib/market-repository";
import type { ItemMarket } from "@/lib/types";

const sorts = [["high", "Highest price"], ["low", "Lowest price"], ["name", "A to Z"]] as const;
type Params = Promise<{ name?: string; sort?: string }>;

export async function generateMetadata({ searchParams }: { searchParams: Params }): Promise<Metadata> {
  const { name } = await searchParams;
  return { title: name ? `${name} prices` : "Item prices" };
}

function sorted(markets: ItemMarket[], sort: string): ItemMarket[] {
  if (sort === "low") return [...markets].reverse();
  if (sort === "name") return [...markets].sort((left, right) => variantName(left).localeCompare(variantName(right)));
  return markets;
}

function PriceGrid({ markets }: { markets: ItemMarket[] }) {
  return (
    <ul className="price-grid">
      {markets.map(market => (
        <li key={market.stableId}>
          <Link href={`/markets/${encodeURIComponent(market.stableId)}`}>
            <span className="variant" data-quality={market.quality?.toLowerCase() ?? "unusual"}>{variantName(market)}</span>
            <b>{keys(market.priceKeys)}</b>
            {monthAndYear(market.priceSetAt) && <small>set {monthAndYear(market.priceSetAt)}</small>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default async function ItemPage({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const name = params.name?.trim().slice(0, 120) ?? "";
  if (!name) notFound();
  const { unusual, community } = await itemMarkets(name);
  const first = unusual[0] ?? community[0];
  if (!first) notFound();
  const sort = sorts.some(([value]) => value === params.sort) ? params.sort! : "high";

  return (
    <main>
      <Link href="/" className="back">← Back to search</Link>
      <section className="detail">
        <ItemSlot src={first.imageUrl} quality={unusual.length ? null : first.quality} size="large" />
        <div className="detail-name">
          <h1>{first.itemName}</h1>
          <p className="item-summary">
            {unusual.length > 0
              ? `${unusual.length} Unusual ${unusual.length === 1 ? "effect" : "effects"}, from ${keys(unusual[unusual.length - 1].priceKeys)} to ${keys(unusual[0].priceKeys)}.`
              : `${community.length} community ${community.length === 1 ? "price" : "prices"}. No Unusual version is priced.`}
          </p>
        </div>
      </section>

      <nav className="tabs item-sorts" aria-label="Sort prices">
        {sorts.map(([value, label]) => (
          <Link key={value} href={`/item?${new URLSearchParams({ name, sort: value })}`} aria-current={value === sort ? "true" : undefined} scroll={false}>{label}</Link>
        ))}
      </nav>

      {unusual.length > 0 && <section aria-labelledby="unusual-title"><h2 id="unusual-title">Unusual effects</h2><PriceGrid markets={sorted(unusual, sort)} /></section>}
      {community.length > 0 && <section aria-labelledby="community-title"><h2 id="community-title">Other qualities</h2><PriceGrid markets={sorted(community, sort)} /></section>}

      <p className="section-note">Prices are backpack.tf guide prices, not completed sales. The date shows when each price was last set.</p>
    </main>
  );
}
