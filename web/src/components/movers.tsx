import Link from "next/link";

import { ItemSlot } from "@/components/item-slot";
import { keys, variantName } from "@/lib/format";
import { priceMovers } from "@/lib/market-repository";
import type { Dataset, Mover } from "@/lib/types";

function MoverList({ title, direction, movers }: { title: string; direction: "up" | "down"; movers: Mover[] }) {
  return (
    <div className="mover-group">
      <h3 className={direction}>{title}</h3>
      {movers.length ? (
        <ul className="mover-grid">
          {movers.map(mover => {
            const change = (mover.priceKeys - mover.priorKeys) / mover.priorKeys * 100;
            return (
              <li key={mover.stableId}>
                <Link className="mover" href={`/markets/${encodeURIComponent(mover.stableId)}`}>
                  <ItemSlot src={mover.imageUrl} quality={mover.quality} size="medium" />
                  <strong>{mover.itemName}</strong>
                  <small className="variant" data-quality={mover.quality?.toLowerCase() ?? "unusual"}>{variantName(mover)}</small>
                  <b>{keys(mover.priceKeys)}</b>
                  <span className={direction}>{change > 0 ? "▲ +" : "▼ "}{change.toLocaleString("en-GB", { maximumFractionDigits: Math.abs(change) < 10 ? 1 : 0 })}%</span>
                  <span className="was">was {keys(mover.priorKeys)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : <p className="empty">Nothing {direction === "up" ? "rose" : "fell"} in this period.</p>}
    </div>
  );
}

export async function Movers({ dataset, latest }: { dataset: Dataset; latest: number }) {
  const { rising, falling, days } = await priceMovers(dataset, latest);
  return (
    <>
      <p className="section-note">Change in guide price over the last {days} days. These are not completed sales.</p>
      <MoverList title="Going up" direction="up" movers={rising} />
      <MoverList title="Going down" direction="down" movers={falling} />
    </>
  );
}
