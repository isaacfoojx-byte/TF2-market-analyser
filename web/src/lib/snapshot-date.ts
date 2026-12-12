const snapshotDate = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

export function snapshotTime(timestamp: string): number {
  // Older snapshots omit the offset. Use their recorded clock time consistently across environments.
  return Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/i.test(timestamp) ? timestamp : `${timestamp}Z`);
}

export function formatSnapshotDate(timestamp: string): string {
  const time = snapshotTime(timestamp);
  return Number.isFinite(time) ? snapshotDate.format(time) : "Unknown date";
}
