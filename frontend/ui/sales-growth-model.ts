import type { components } from "../contracts/commissions-v1";

type Schema = components["schemas"];
export type GrowthReport = Schema["GrowthReport"];
export type GrowthPerson = Schema["GrowthPerson"];
export type GrowthBucket = Schema["GrowthBucket"];
export type GrowthInterval = Schema["GrowthInterval"];
export type Comparison = Schema["Comparison"];
export type GrowthQuery = { interval: GrowthInterval; comparison: Comparison; from?: string; to?: string };

export function income(bucket: GrowthBucket) {
  return bucket.normalMinor + bucket.cateringMinor;
}

export function combine(buckets: GrowthBucket[]): GrowthBucket {
  if (!buckets.length) throw new Error("Select at least one salesperson.");
  return buckets.reduce((a, b) => ({
    ...a,
    normalMinor: a.normalMinor + b.normalMinor,
    cateringMinor: a.cateringMinor + b.cateringMinor,
    previousMinor: a.previousMinor + b.previousMinor,
    count: a.count + b.count,
    previousCount: a.previousCount + b.previousCount,
    targetMinor: a.targetMinor === null || b.targetMinor === null ? null : a.targetMinor + b.targetMinor,
  }));
}

export function growth(value: number, prior: number) {
  if (!prior) return "—";
  const sign = value > prior ? "+" : value < prior ? "−" : "";
  return sign + (Math.abs(value - prior) * 100 / prior).toFixed(1) + "%";
}

export function parseTarget(text: string) {
  if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(text.trim())) return null;
  const [whole, fraction = ""] = text.trim().split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function dateRange(from: string, to: string) {
  const start = new Date(from + "T00:00:00Z");
  const end = new Date(to + "T00:00:00Z");
  const fmt = (d: Date, options: Intl.DateTimeFormatOptions) =>
    d.toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
  const sameYear = start.getUTCFullYear() === end.getUTCFullYear();
  const sameMonth = sameYear && start.getUTCMonth() === end.getUTCMonth();
  const fullMonths = from.endsWith("-01") && new Date(end.valueOf() + 86400000).getUTCDate() === 1;
  const fullYears = from.endsWith("-01-01") && to.endsWith("-12-31");
  const last = fmt(end, { day: fullMonths ? undefined : "numeric", month: fullYears ? undefined : "short", year: "numeric" });
  if (from === to || (sameMonth && fullMonths) || (sameYear && fullYears)) return last;
  return fmt(start, { day: fullMonths ? undefined : "numeric", month: sameMonth || fullYears ? undefined : "short",
    year: sameYear ? undefined : "numeric" }) + " – " + last;
}
