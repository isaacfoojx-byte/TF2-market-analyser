import Link from "next/link";

import { ItemSlot } from "@/components/item-slot";
import { keys, monthAndYear, variantName } from "@/lib/format";
import { priceMovers } from "@/lib/market-repository";
import type { Dataset, Mover } from "@/lib/types";

function MoverList({ title, tone, movers, empty, note }: { title: string; tone?: "up" | "down"; movers: Mover[]; empty?: string; note?: string }) {
  return (
    <div className="mover-group">
      <h3 className={tone}>{title}</h3>
      {note && <p className="section-note">{note}</p>}
      {movers.length ? (
        <ul className="mover-grid">
          {movers.map(mover => {
            const change = (mover.priceKeys - mover.priorKeys) / mover.priorKeys * 100;
            const direction = change > 0 ? "up" : "down";
            const set = note ? monthAndYear(mover.priorSetAt) : null;
            return (
              <li key={mover.stableId}>
                <Link className="mover" href={`/markets/${encodeURIComponent(mover.stableId)}`}>
                  <ItemSlot src={mover.imageUrl} quality={mover.quality} size="medium" />
                  <strong>{mover.itemName}</strong>
                  <small className="variant" data-quality={mover.quality?.toLowerCase() ?? "unusual"}>{variantName(mover)}</small>
                  <b>{keys(mover.priceKeys)}</b>
                  <span className={direction}>{change > 0 ? "▲ +" : "▼ "}{change.toLocaleString("en-GB", { maximumFractionDigits: Math.abs(change) < 10 ? 1 : 0 })}%</span>
                  <span className="was">was {keys(mover.priorKeys)}{set && `, set ${set}`}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : <p className="empty">{empty}</p>}
    </div>
  );
}

export async function Movers({ dataset, latest }: { dataset: Dataset; latest: number }) {
  const { rising, falling, repriced, days } = await priceMovers(dataset, latest);
  return (
    <>
      <p className="section-note">Change in guide price over the last {days} days. These are not completed sales.</p>
      <MoverList title="Going up" tone="up" movers={rising} empty="No recent price rose in this period." />
      <MoverList title="Going down" tone="down" movers={falling} empty="No recent price fell in this period." />
      {repriced.length > 0 && (
        <MoverList title="Old prices updated" movers={repriced}
          note="These prices had stood for more than a year. A big change here may be the guide catching up, not a sudden shift in demand." />
      )}
    </>
  );
}
