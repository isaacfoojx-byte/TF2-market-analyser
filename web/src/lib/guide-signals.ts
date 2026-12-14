import { createHash } from "node:crypto";
import { snapshotTime } from "@/lib/snapshot-date";

type Quote = { stableId: string; defindex: number; effectId: number; priceKeys: number };
type Estimate = { estimatedKeys: number; differencePct: number; otherEffects: number; otherItems: number };

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return (sorted[middle] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2;
}

function group<T>(values: T[], key: (value: T) => number) {
  const groups = new Map<number, T[]>();
  for (const value of values) {
    const id = key(value);
    const members = groups.get(id);
    if (members) members.push(value);
    else groups.set(id, [value]);
  }
  return groups;
}

/** Vercel implementation of analytics/guide_signals.py, hat_effect_log_ridge_cross_fit_v1. */
export function guideEstimates(quotes: Quote[]) {
  const valid = quotes.filter(q => Number.isFinite(q.priceKeys) && q.priceKeys > 0).map(q => ({
    ...q,
    fold: createHash("sha256").update(`${q.defindex}:${q.effectId}`).digest().readUInt32BE() % 5,
    logPrice: Math.log(q.priceKeys),
  }));
  const estimates = new Map<string, Estimate>();
  for (let fold = 0; fold < 5; fold++) {
    const train = valid.filter(q => q.fold !== fold);
    if (!train.length) continue;
    const hats = group(train, q => q.defindex);
    const effects = group(train, q => q.effectId);
    const center = median(train.map(q => q.logPrice));
    const hatTerms = new Map<number, number>();
    const effectTerms = new Map<number, number>();
    for (let iteration = 0; iteration < 24; iteration++) {
      for (const [id, members] of hats) {
        const total = members.reduce((sum, q) => sum + q.logPrice - center - (effectTerms.get(q.effectId) ?? 0), 0);
        hatTerms.set(id, total / (members.length + 2));
      }
      for (const [id, members] of effects) {
        const total = members.reduce((sum, q) => sum + q.logPrice - center - (hatTerms.get(q.defindex) ?? 0), 0);
        effectTerms.set(id, total / (members.length + 2));
      }
    }
    const hatSupport = new Map([...hats].map(([id, members]) => [id, new Set(members.map(q => q.effectId)).size]));
    const effectSupport = new Map([...effects].map(([id, members]) => [id, new Set(members.map(q => q.defindex)).size]));
    for (const q of valid) {
      if (q.fold !== fold) continue;
      const otherEffects = hatSupport.get(q.defindex) ?? 0;
      const otherItems = effectSupport.get(q.effectId) ?? 0;
      if (Math.min(otherEffects, otherItems) < 3) continue;
      const estimatedKeys = Math.exp(center + hatTerms.get(q.defindex)! + effectTerms.get(q.effectId)!);
      estimates.set(q.stableId, { estimatedKeys, differencePct: 100 * (q.priceKeys / estimatedKeys - 1), otherEffects, otherItems });
    }
  }
  return estimates;
}

export function guideTrust(
  sourceUpdatedAt: string | null, collectedAt: string, history: (string | null)[], peers: (string | null)[],
) {
  const day = 86_400_000;
  const collected = snapshotTime(collectedAt);
  const updated = sourceUpdatedAt ? snapshotTime(sourceUpdatedAt) : NaN;
  if (!Number.isFinite(collected) || !Number.isFinite(updated) || updated > collected) return null;
  const age = (collected - updated) / day;
  const dates = [...new Set([updated, ...history.flatMap(value => value ? [snapshotTime(value)] : [])])]
    .filter(time => Number.isFinite(time) && time <= updated).sort((a, b) => a - b);
  const intervals = dates.slice(1).map((time, index) => (time - dates[index]) / day);
  const typical = intervals.length >= 2 ? median(intervals) : null;
  const datedPeers = peers.flatMap(value => value ? [snapshotTime(value)] : [])
    .filter(time => Number.isFinite(time) && time <= collected);
  const newer = datedPeers.filter(time => time > updated).length;
  let score = 100 - 50 * Math.min(age / 365, 1);
  if (typical) score -= 25 * Math.min(age / (2 * typical), 1);
  if (datedPeers.length >= 5) score -= 25 * newer / datedPeers.length;
  // Python round() uses ties to even.
  const floor = Math.floor(score);
  score = score - floor === 0.5 && floor % 2 === 0 ? floor : Math.round(score);
  return {
    score,
    label: score >= 80 ? "Recent" : score >= 50 ? "Review" : "Stale",
    ageDays: Math.round(age),
    typicalDays: typical === null ? null : Math.round(typical),
    newerPeers: newer,
    datedPeers: datedPeers.length,
  };
}
