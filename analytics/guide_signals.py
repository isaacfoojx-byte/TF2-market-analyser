"""Cross-sectional guide estimates and source-price freshness signals."""

from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
from hashlib import sha256
from math import exp, isfinite, log
from statistics import median


@dataclass(frozen=True)
class GuideQuote:
    stable_id: str
    defindex: int
    effect_id: int
    price_keys: float


def guide_estimates(quotes: list[GuideQuote], folds: int = 5) -> dict[str, dict]:
    """Predict each combination from other combinations in the same snapshot."""
    if folds < 2:
        raise ValueError("At least two folds are required")
    quotes = [q for q in quotes if isfinite(q.price_keys) and q.price_keys > 0]
    folds_by_pair = {
        (q.defindex, q.effect_id): int.from_bytes(
            sha256(f"{q.defindex}:{q.effect_id}".encode()).digest()[:4], "big"
        ) % folds for q in quotes
    }
    estimates = {}
    for fold in range(folds):
        train = [q for q in quotes if folds_by_pair[q.defindex, q.effect_id] != fold]
        if not train:
            continue
        responses = [log(q.price_keys) for q in train]
        hats, effects = defaultdict(list), defaultdict(list)
        for i, q in enumerate(train):
            hats[q.defindex].append(i)
            effects[q.effect_id].append(i)
        center = median(responses)
        hat_terms, effect_terms = {}, {}
        for _ in range(24):
            # Ridge shrinkage towards zero limits extreme estimates from sparse groups.
            hat_terms = {
                hat: sum(responses[i] - center - effect_terms.get(train[i].effect_id, 0)
                         for i in indices) / (len(indices) + 2)
                for hat, indices in hats.items()
            }
            effect_terms = {
                effect: sum(responses[i] - center - hat_terms[train[i].defindex]
                            for i in indices) / (len(indices) + 2)
                for effect, indices in effects.items()
            }
        hat_support = defaultdict(set)
        effect_support = defaultdict(set)
        for q in train:
            hat_support[q.defindex].add(q.effect_id)
            effect_support[q.effect_id].add(q.defindex)
        for q in quotes:
            if folds_by_pair[q.defindex, q.effect_id] != fold:
                continue
            hat_count = len(hat_support[q.defindex])
            effect_count = len(effect_support[q.effect_id])
            if min(hat_count, effect_count) < 3:
                continue
            estimate = exp(center + hat_terms[q.defindex] + effect_terms[q.effect_id])
            estimates[q.stable_id] = {
                "estimated_guide_keys": estimate,
                "guide_difference_pct": 100 * (q.price_keys / estimate - 1),
                "effect_multiplier": exp(effect_terms[q.effect_id]),
                "other_effects_on_item": hat_count,
                "other_items_with_effect": effect_count,
            }
    return estimates


def utc_time(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    return parsed.replace(tzinfo=timezone.utc) if parsed.tzinfo is None else parsed.astimezone(timezone.utc)


def guide_trust(
    source_updated_at: str | None, collected_at: str, history_updates: list[str | None],
    peer_updates: list[str | None],
) -> dict:
    """Score guide recency at collection time using observable evidence."""
    collected = utc_time(collected_at)
    updated = utc_time(source_updated_at)
    if collected is None or updated is None or updated > collected:
        return {"score": None, "label": "unknown", "reason": "No valid guide update timestamp"}
    age = (collected - updated).total_seconds() / 86400
    history = sorted({t for value in history_updates if (t := utc_time(value)) and t <= updated} | {updated})
    intervals = [(b - a).total_seconds() / 86400 for a, b in zip(history, history[1:])]
    typical = median(intervals) if len(intervals) >= 2 else None
    peers = Counter(
        "newer" if t > updated else "same_or_older"
        for value in peer_updates if (t := utc_time(value)) and t <= collected
    )
    known = sum(peers.values())
    newer = peers["newer"]
    score = 100 - 50 * min(age / 365, 1)
    if typical:
        score -= 25 * min(age / (2 * typical), 1)
    if known >= 5:
        score -= 25 * newer / known
    score = round(score)
    return {
        "score": score,
        "label": "recent" if score >= 80 else "review" if score >= 50 else "stale",
        "reason": f"Guide updated {age:.0f} days before the snapshot; "
                  f"{newer} of {known} peers with known dates were updated more recently",
        "source_age_days": age,
        "typical_update_interval_days": typical,
        "newer_peers": newer,
        "dated_peers": known,
    }
