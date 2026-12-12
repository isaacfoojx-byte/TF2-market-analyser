import { formatSnapshotDate, snapshotTime } from "@/lib/snapshot-date";
import type { HistoryPoint } from "@/lib/types";

export function PriceChart({ points }: { points: HistoryPoint[] }) {
  const timeline = points.map(point => ({ point, time: snapshotTime(point.collectedAt) }))
    .filter(({ time }) => Number.isFinite(time))
    .sort((left, right) => left.time - right.time);
  const first = timeline[0];
  const last = timeline.at(-1);
  if (!first || !last || first.time === last.time) {
    return <div className="empty">More snapshots are needed for a trend line.</div>;
  }

  const width = 900;
  const height = 320;
  const padding = 34;
  const elapsed = last.time - first.time;
  const values = timeline.map(({ point }) => point.priceKeys);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const spread = max - min || Math.max(max * 0.1, 1);
  const coordinates = timeline.map(({ point, time }) => ({
    point,
    x: padding + (time - first.time) / elapsed * (width - padding * 2),
    y: height - padding - (point.priceKeys - min) / spread * (height - padding * 2),
  }));
  const line = coordinates.map(({ x, y }, index) => `${index ? "L" : "M"} ${x} ${y}`).join(" ");

  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Price history from ${min.toFixed(2)} to ${max.toFixed(2)} keys`}>
        <defs>
          <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f1a43c" stopOpacity=".35" />
            <stop offset="1" stopColor="#f1a43c" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3].map(index => {
          const y = padding + index / 3 * (height - padding * 2);
          return <line key={index} x1={padding} x2={width - padding} y1={y} y2={y} className="grid" />;
        })}
        <path d={`${line} L ${width - padding} ${height - padding} L ${padding} ${height - padding} Z`} fill="url(#fill)" />
        <path d={line} className="trend" />
        {coordinates.map(({ x, y, point }) => (
          <circle key={point.collectedAt} cx={x} cy={y} r="3.5">
            <title>{`${formatSnapshotDate(point.collectedAt)}: ${point.priceKeys.toFixed(2)} keys`}</title>
          </circle>
        ))}
      </svg>
      <figcaption>
        <time dateTime={first.point.collectedAt}>{formatSnapshotDate(first.point.collectedAt)}</time>
        <time dateTime={last.point.collectedAt}>{formatSnapshotDate(last.point.collectedAt)}</time>
      </figcaption>
    </figure>
  );
}
