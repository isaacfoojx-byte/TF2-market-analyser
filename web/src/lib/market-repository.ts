import Database from "better-sqlite3";
import path from "node:path";
import postgres, { Sql } from "postgres";
import { itemImage } from "@/lib/item-images";
import { oldPriceDate } from "@/lib/old-price-dates";
import { snapshotTime } from "@/lib/snapshot-date";
import freshness from "@/lib/snapshot-freshness.json";
import type { CurrentPrice, Dataset, HistoryPoint, MarketDetail, MarketPage, ItemMarket, MarketSort, MarketSummary, Mover, Movers, SearchOptions, Suggestions, WatchlistQuote } from "@/lib/types";

type Row = Record<string, unknown>;
const datasets = new Set<Dataset>(["unusual", "community"]);
function validateDataset(value: string): asserts value is Dataset { if (!datasets.has(value as Dataset)) throw new RangeError(`Unsupported dataset: ${value}`); }
const num = (value: unknown) => typeof value === "number" ? value : Number(value);
const currentPrice = (r: Row): CurrentPrice => ({ collectedAt: String(r.collected_at), priceKeys: num(r.price_keys), priceRef: num(r.price_ref) });
const image = (r: Row) => itemImage(r.defindex == null ? null : num(r.defindex), String(r.item_name));
const summary = (r: Row): MarketSummary => ({ stableId: String(r.stable_id), dataset: String(r.dataset) as Dataset, itemName: String(r.item_name), effectName: r.effect_name == null ? null : String(r.effect_name), quality: r.quality == null ? null : String(r.quality), craftable: r.craftable == null ? null : Boolean(r.craftable), imageUrl: image(r), ...currentPrice(r) });
const point = (r: Row): HistoryPoint => ({ collectedAt: String(r.collected_at), priceKeys: num(r.price_keys), priceRef: num(r.price_ref), keyPriceRef: r.key_price_ref == null ? null : num(r.key_price_ref), sourceUpdatedAt: r.source_updated_at == null ? null : String(r.source_updated_at), qualityFlags: r.quality_flags == null ? null : String(r.quality_flags) });

let local: Database.Database | undefined;
let remote: Sql | undefined;
function sqlite() { const file = process.env.TFANALYTICS_SQLITE_PATH ?? path.resolve(process.cwd(), "..", "database", "market_v2.db"); local ??= new Database(file, { readonly: true, fileMustExist: true }); local.pragma("query_only = ON"); return local; }
function pg() { if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not configured"); remote ??= postgres(process.env.DATABASE_URL, { max: 5, idle_timeout: 20, connect_timeout: 10, ssl: "require" }); return remote; }

export async function latestSnapshotStatuses() {
  const sql = "SELECT dataset, MAX(collected_at) AS collected_at FROM snapshots GROUP BY dataset";
  const rows = process.env.DATABASE_URL ? await pg().unsafe(sql) as Row[] : sqlite().prepare(sql).all() as Row[];
  const cutoff = Date.now() - freshness.maxAgeHours * 3_600_000;
  return new Map(rows.map(row => {
    const timestamp = String(row.collected_at);
    const time = snapshotTime(timestamp);
    return [String(row.dataset), { timestamp, time, stale: time < cutoff }];
  }));
}

function currentPriceJoin(join: "JOIN" | "LEFT JOIN") {
  // The local SQLite importer retains every priced observation instead of materializing current_prices.
  const observations = process.env.DATABASE_URL
    ? "current_prices o ON o.market_id=m.market_id"
    : `price_observations o ON o.market_id=m.market_id AND o.snapshot_id=(
        SELECT snapshot_id FROM snapshots WHERE dataset=m.dataset ORDER BY collected_at DESC LIMIT 1
      )`;
  return `${join} ${observations} ${join} snapshots s ON s.snapshot_id=o.snapshot_id`;
}

async function queryRows(sql: string, params: unknown[]): Promise<Row[]> {
  if (!process.env.DATABASE_URL) return sqlite().prepare(sql).all(...params) as Row[];
  let position = 0;
  return await pg().unsafe(sql.replace(/\?/g, () => `$${++position}`), params as string[]) as Row[];
}

export const PAGE_SIZE = 30;
const orderings: Record<MarketSort, string> = {
  name: "m.item_name,m.effect_name,m.quality,m.stable_id",
  "price-desc": "o.price_keys DESC,m.item_name,m.effect_name,m.stable_id",
  "price-asc": "o.price_keys ASC,m.item_name,m.effect_name,m.stable_id",
};
export const isMarketSort = (value: unknown): value is MarketSort => typeof value === "string" && Object.hasOwn(orderings, value);
// Unusual markets are told apart by effect, community prices by quality.
const variantColumn = (dataset: Dataset) => dataset === "unusual" ? "m.effect_name" : "m.quality";

/** One condition per typed word: each must start a word somewhere in `text`. */
function wordFilter(text: string, query: string): { conditions: string[]; params: string[] } {
  const words = query.trim().toLowerCase().split(/[\s-]+/).filter(Boolean).slice(0, 8);
  // The leading space lets "% word%" match word starts, so "team" does not match "Steaming".
  const haystack = `REPLACE(LOWER(' ' || ${text}),'-',' ')`;
  return {
    conditions: words.map(() => `${haystack} LIKE ? ESCAPE '!'`),
    params: words.map(word => `% ${word.replace(/[!%_]/g, "!$&")}%`),
  };
}

/** Every word must start a word in the item, effect, quality or dataset, in any order. */
export async function searchMarkets(dataset: string, options: SearchOptions = {}): Promise<MarketPage> {
  validateDataset(dataset);
  const limit = Math.min(Math.max(Math.trunc(options.limit ?? PAGE_SIZE), 1), 100);
  const sort = isMarketSort(options.sort) ? options.sort : "name";
  const match = wordFilter("m.item_name || ' ' || COALESCE(m.effect_name,'') || ' ' || COALESCE(m.quality,'') || ' ' || m.dataset", options.query ?? "");
  const conditions = ["m.dataset=?", ...match.conditions];
  const params: unknown[] = [dataset, ...match.params];
  if (options.variant) { conditions.push(`${variantColumn(dataset)}=?`); params.push(options.variant); }
  const from = `FROM markets m ${currentPriceJoin("JOIN")} WHERE ${conditions.join(" AND ")}`;
  const total = num((await queryRows(`SELECT COUNT(*) AS total ${from}`, params))[0].total);
  const pages = Math.max(Math.ceil(total / limit), 1);
  const page = Math.min(Math.max(Math.trunc(options.page ?? 1) || 1, 1), pages);
  const rows = await queryRows(
    `SELECT m.stable_id,m.dataset,m.defindex,m.item_name,m.effect_name,m.quality,m.craftable,s.collected_at,o.price_keys,o.price_ref
     ${from} ORDER BY ${orderings[sort]} LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit],
  );
  return { markets: rows.map(summary), total, page, pages };
}

/** Effects (Unusual) or qualities (community) that have a current price. */
export async function marketVariants(dataset: Dataset): Promise<string[]> {
  const column = variantColumn(dataset);
  const rows = await queryRows(
    `SELECT DISTINCT ${column} AS variant FROM markets m ${currentPriceJoin("JOIN")}
     WHERE m.dataset=? AND ${column} IS NOT NULL ORDER BY variant`,
    [dataset],
  );
  return rows.map(row => String(row.variant));
}

const MOVER_DAYS = 30;
const MOVER_COUNT = 6;
// A price this old was probably out of date, so its jump is listed separately.
const STALE_DAYS = 365;
// Cheaper items swing wildly in percentage terms, so they are left out of the lists.
const moverFloor: Record<Dataset, number> = { unusual: 5, community: 1 };
const moverCache = new Map<string, Promise<Movers>>();

const isoBefore = (time: number, days: number) => new Date(time - days * 86_400_000).toISOString().slice(0, 19);
const optionalText = (value: unknown) => value == null || value === "" ? null : String(value);

async function findMovers(dataset: Dataset, latest: number): Promise<Movers> {
  const cutoff = isoBefore(latest, MOVER_DAYS);
  const staleBefore = isoBefore(latest, MOVER_DAYS + STALE_DAYS);
  // The hosted database stores only changes, so the price on the cutoff date is the
  // last one recorded before it. Local SQLite has every market in every snapshot.
  const before = process.env.DATABASE_URL
    ? `SELECT DISTINCT ON (p.market_id) p.market_id,p.price_keys AS prior_keys,p.source_updated_at AS prior_set_at
       FROM price_observations p JOIN snapshots ps ON ps.snapshot_id=p.snapshot_id
       WHERE ps.dataset=? AND ps.collected_at<=?
       ORDER BY p.market_id,ps.collected_at DESC`
    : `SELECT market_id,price_keys AS prior_keys,source_updated_at AS prior_set_at FROM price_observations
       WHERE snapshot_id=(SELECT snapshot_id FROM snapshots WHERE dataset=? AND collected_at<=?
                          ORDER BY collected_at DESC LIMIT 1)`;
  const rows = await queryRows(
    `WITH before AS (${before}), priced AS (
       SELECT m.stable_id,m.dataset,m.defindex,m.item_name,m.effect_name,m.quality,m.craftable,
              s.collected_at,o.price_keys,o.price_ref,b.prior_keys,b.prior_set_at
       FROM markets m JOIN before b ON b.market_id=m.market_id
       ${currentPriceJoin("JOIN")} WHERE m.dataset=?
     )
     SELECT * FROM priced WHERE prior_keys>=? AND ABS(price_keys-prior_keys)>=0.005
     ORDER BY stable_id`,
    [dataset, cutoff, dataset, moverFloor[dataset]],
  );
  const movers: Mover[] = rows.map(row => {
    const priorKeys = num(row.prior_keys);
    const priorSetAt = optionalText(row.prior_set_at) ?? oldPriceDate(String(row.stable_id), priorKeys);
    return { ...summary(row), priorKeys, priorSetAt };
  });
  const stale = (mover: Mover) => mover.priorSetAt !== null && mover.priorSetAt < staleBefore;
  const size = (mover: Mover) => Math.max(mover.priceKeys / mover.priorKeys, mover.priorKeys / mover.priceKeys);
  const largest = (group: Mover[]) => group.sort((left, right) => size(right) - size(left)).slice(0, MOVER_COUNT);
  const recent = movers.filter(mover => !stale(mover));
  return {
    rising: largest(recent.filter(mover => mover.priceKeys > mover.priorKeys)),
    // A fall from 10 to 5 is as large as a rise from 5 to 10.
    falling: largest(recent.filter(mover => mover.priceKeys < mover.priorKeys)),
    repriced: largest(movers.filter(stale)),
    days: MOVER_DAYS,
  };
}

/** Largest 30-day changes. The result is kept until a newer snapshot arrives. */
export function priceMovers(dataset: Dataset, latest: number): Promise<Movers> {
  const key = `${dataset}:${latest}`;
  let cached = moverCache.get(key);
  if (!cached) {
    cached = findMovers(dataset, latest);
    moverCache.set(key, cached);
    cached.catch(() => moverCache.delete(key));
  }
  return cached;
}

/** Every priced effect and quality of one item, dearest first. */
export async function itemMarkets(name: string): Promise<{ unusual: ItemMarket[]; community: ItemMarket[] }> {
  // The two price lists do not always agree on a leading "The".
  const bare = name.replace(/^The /, "");
  const found = await Promise.all((["unusual", "community"] as const).map(dataset => queryRows(
    `SELECT m.stable_id,m.dataset,m.defindex,m.item_name,m.effect_name,m.quality,m.craftable,
            s.collected_at,o.price_keys,o.price_ref,o.source_updated_at
     FROM markets m ${currentPriceJoin("JOIN")}
     WHERE m.dataset=? AND m.item_name IN (?,?)
     ORDER BY o.price_keys DESC,m.effect_name,m.quality,m.stable_id`,
    [dataset, bare, `The ${bare}`],
  )));
  const toItem = (row: Row): ItemMarket => ({ ...summary(row), priceSetAt: optionalText(row.source_updated_at) });
  return { unusual: found[0].map(toItem), community: found[1].map(toItem) };
}

/** Items and effects that match what has been typed so far. */
export async function searchSuggestions(dataset: string, query: string): Promise<Suggestions> {
  validateDataset(dataset);
  const text = query.trim().slice(0, 60);
  const none: Suggestions = { items: [], effects: [], markets: [] };
  if (text.length < 2) return none;

  async function names(column: string, limit: number): Promise<Row[]> {
    const match = wordFilter(column, text);
    if (!match.conditions.length) return [];
    const prefix = `${text.toLowerCase().replace(/[!%_]/g, "!$&")}%`;
    return queryRows(
      `SELECT ${column} AS name,MIN(m.defindex) AS defindex,COUNT(*) AS total
       FROM markets m ${currentPriceJoin("JOIN")}
       WHERE m.dataset=? AND ${match.conditions.join(" AND ")}
       GROUP BY ${column}
       ORDER BY CASE WHEN LOWER(${column}) LIKE ? ESCAPE '!' THEN 0 ELSE 1 END,LENGTH(${column}),${column}
       LIMIT ?`,
      [dataset, ...match.params, prefix, limit],
    );
  }

  const [items, effects] = await Promise.all([
    names("m.item_name", 5),
    dataset === "unusual" ? names("m.effect_name", 4) : Promise.resolve<Row[]>([]),
  ]);
  // "burning flames team captain" names no single item or effect, only a market.
  const markets = items.length || effects.length ? [] : (await searchMarkets(dataset, { query: text, limit: 5 })).markets;
  return {
    items: items.map(row => ({
      name: String(row.name),
      count: num(row.total),
      imageUrl: itemImage(row.defindex == null ? null : num(row.defindex), String(row.name)),
    })),
    effects: effects.map(row => ({ name: String(row.name), count: num(row.total) })),
    markets,
  };
}

export async function marketDetail(id: string): Promise<MarketDetail|null> {
  const marketSql = `SELECT m.stable_id,m.dataset,m.defindex,m.item_name,m.effect_name,m.quality,m.craftable,m.first_seen_at,m.last_seen_at,
    s.collected_at,o.price_keys,o.price_ref
    FROM markets m ${currentPriceJoin("LEFT JOIN")} WHERE m.stable_id=$id`;
  const historySql="SELECT s.collected_at,o.price_keys,o.price_ref,o.key_price_ref,o.source_updated_at,o.quality_flags FROM markets m JOIN price_observations o USING(market_id) JOIN snapshots s USING(snapshot_id) WHERE m.stable_id=$id ORDER BY s.collected_at";
  let market: Row|undefined; let history: Row[];
  if(process.env.DATABASE_URL){ const [a,b]=await Promise.all([pg().unsafe(marketSql.replace("$id","$1"),[id]),pg().unsafe(historySql.replace("$id","$1"),[id])]); market=a[0] as Row|undefined; history=b as Row[]; }
  else { market=sqlite().prepare(marketSql.replace("$id","?")).get(id) as Row|undefined; history=sqlite().prepare(historySql.replace("$id","?")).all(id) as Row[]; }
  if(!market) return null;
  return { stableId:String(market.stable_id),dataset:String(market.dataset) as Dataset,itemName:String(market.item_name),effectName:market.effect_name==null?null:String(market.effect_name),quality:market.quality==null?null:String(market.quality),craftable:market.craftable==null?null:Boolean(market.craftable),firstSeenAt:String(market.first_seen_at),lastSeenAt:String(market.last_seen_at),currentPrice:market.collected_at==null?null:currentPrice(market),history:history.map(point),imageUrl:image(market) };
}

export async function watchlistQuotes(ids: string[]): Promise<WatchlistQuote[]> {
  if (!ids.length) return [];
  const usePostgres = Boolean(process.env.DATABASE_URL);
  const placeholders = ids.map((_, index) => usePostgres ? `$${index + 1}` : "?").join(",");
  const sql = `
    WITH selected AS (
      SELECT market_id,stable_id,dataset,defindex,item_name,effect_name,quality,craftable
      FROM markets WHERE stable_id IN (${placeholders})
    ), observations AS (
      SELECT p.market_id,s.collected_at,p.price_keys,p.price_ref,
             LAG(p.price_keys) OVER history AS prior_keys,
             LAG(p.price_ref) OVER history AS prior_ref
      FROM selected m JOIN price_observations p USING (market_id)
      JOIN snapshots s USING (snapshot_id)
      WINDOW history AS (PARTITION BY p.market_id ORDER BY s.collected_at)
    ), changes AS (
      SELECT market_id,MAX(collected_at) AS last_changed_at FROM observations
      WHERE prior_keys IS NOT NULL AND (price_keys <> prior_keys OR price_ref <> prior_ref)
      GROUP BY market_id
    )
    SELECT m.stable_id,m.defindex,m.item_name,m.effect_name,m.quality,m.craftable,
           s.collected_at,o.price_keys,o.price_ref,c.last_changed_at
    FROM selected m ${currentPriceJoin("LEFT JOIN")}
    LEFT JOIN changes c ON c.market_id=m.market_id`;
  const rows = usePostgres ? await pg().unsafe(sql, ids) as Row[] : sqlite().prepare(sql).all(...ids) as Row[];
  return rows.map(row => ({
    stableId: String(row.stable_id),
    itemName: String(row.item_name),
    effectName: row.effect_name == null ? null : String(row.effect_name),
    quality: row.quality == null ? null : String(row.quality),
    craftable: row.craftable == null ? null : Boolean(row.craftable),
    currentPrice: row.collected_at == null ? null : currentPrice(row),
    imageUrl: image(row),
    lastChangedAt: row.last_changed_at == null ? null : String(row.last_changed_at),
  }));
}
