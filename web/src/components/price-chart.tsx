"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import { axisTicks, priceSteps } from "@/lib/price-series";
import { formatSnapshotDate, snapshotTime } from "@/lib/snapshot-date";
import type { HistoryPoint } from "@/lib/types";

const HEIGHT = 300;
const TOP = 12;
const BOTTOM = 12;
const RIGHT = 12;
const keys = (value: number) => `${value.toLocaleString("en-GB", { maximumFractionDigits: 2 })} keys`;

/** `asOf` is the latest snapshot that confirmed the price; the last step runs to it. */
export function PriceChart({ points, asOf }: { points: HistoryPoint[]; asOf?: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  const [active, setActive] = useState<number | null>(null);

  const steps = priceSteps(points);
  const first = steps[0];
  const confirmed = asOf ? snapshotTime(asOf) : NaN;
  const lastRecorded = Math.max(...points.map(point => snapshotTime(point.collectedAt)).filter(Number.isFinite));
  const end = Number.isFinite(confirmed) ? Math.max(confirmed, lastRecorded) : lastRecorded;
  const drawable = first !== undefined && end > first.time;

  // Draw in real pixels so that labels stay readable on narrow screens.
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(entry.contentRect.width, 240)));
    observer.observe(element);
    return () => observer.disconnect();
  }, [drawable]);

  if (!drawable) return <div className="empty">More snapshots are needed for a price history.</div>;

  const values = steps.map(step => step.priceKeys);
  const ticks = axisTicks(Math.min(...values), Math.max(...values));
  const low = ticks[0];
  const high = ticks[ticks.length - 1];
  const left = Math.max(...ticks.map(tick => tick.toLocaleString("en-GB").length)) * 7 + 14;
  const x = (time: number) => left + (time - first.time) / (end - first.time) * (width - left - RIGHT);
  const y = (value: number) => HEIGHT - BOTTOM - (value - low) / (high - low) * (HEIGHT - TOP - BOTTOM);
  const line = steps.map((step, index) => index ? `H ${x(step.time)} V ${y(step.priceKeys)}` : `M ${x(step.time)} ${y(step.priceKeys)}`).join(" ") + ` H ${x(end)}`;
  const current = steps[steps.length - 1];
  const index = active === null ? steps.length - 1 : Math.min(active, steps.length - 1);
  const selected = steps[index];
  const until = steps[index + 1]?.time ?? end;
  const endDate = formatSnapshotDate(new Date(end).toISOString());
  const range = `${formatSnapshotDate(selected.collectedAt)} to ${steps[index + 1] ? formatSnapshotDate(steps[index + 1].collectedAt) : endDate}`;

  function pick(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const position = event.clientX - box.left;
    let found = 0;
    steps.forEach((step, i) => { if (x(step.time) <= position) found = i; });
    setActive(found);
  }

  function move(event: KeyboardEvent) {
    const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: steps.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(Math.min(Math.max(next, 0), steps.length - 1));
  }

  return (
    <figure className="chart">
      <p className="chart-readout" aria-live="polite"><strong>{keys(selected.priceKeys)}</strong> <span>{range}</span></p>
      <div ref={frame}>
        <svg width="100%" height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} tabIndex={0} role="img"
          aria-label={`Price history from ${Math.min(...values).toFixed(2)} to ${Math.max(...values).toFixed(2)} keys. Use the arrow keys to read each price change.`}
          onPointerMove={pick} onPointerDown={pick} onPointerLeave={event => { if (event.pointerType === "mouse") setActive(null); }} onKeyDown={move}>
          {ticks.map(tick => (
            <g key={tick}>
              <line x1={left} x2={width - RIGHT} y1={y(tick)} y2={y(tick)} className="grid" />
              <text x={left - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="tick">{tick.toLocaleString("en-GB")}</text>
            </g>
          ))}
          <rect x={x(selected.time)} width={Math.max(x(until) - x(selected.time), 1)} y={TOP} height={HEIGHT - TOP - BOTTOM} className="chart-band" />
          <path d={line} className="trend" />
          {steps.map((step, i) => (
            <circle key={step.collectedAt} cx={x(step.time)} cy={y(step.priceKeys)} r={i === index ? 6 : 4} className="mark">
              <title>{`${formatSnapshotDate(step.collectedAt)}: ${step.priceKeys.toFixed(2)} keys`}</title>
            </circle>
          ))}
          <circle cx={x(end)} cy={y(current.priceKeys)} r="4" className="end-mark" />
        </svg>
      </div>
      <figcaption style={{ paddingLeft: left }}>
        <time dateTime={first.collectedAt}>{formatSnapshotDate(first.collectedAt)}</time>
        <time dateTime={new Date(end).toISOString()}>{endDate}</time>
      </figcaption>
      <details className="chart-table">
        <summary>Show price changes as a table</summary>
        <table>
          <thead><tr><th scope="col">From</th><th scope="col">Price</th></tr></thead>
          <tbody>{[...steps].reverse().map(step => <tr key={step.collectedAt}><td>{formatSnapshotDate(step.collectedAt)}</td><td>{keys(step.priceKeys)}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}
