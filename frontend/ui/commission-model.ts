import type { components } from "@/contracts/commissions-v1";

export type CommissionReport = components["schemas"]["CommissionReport"];
export type Person = components["schemas"]["Person"];
export type Statement = components["schemas"]["Statement"];
export type Invite = components["schemas"]["Invite"];

export function parseRate(text: string) {
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(text)) return null;
  const bps = Math.round(Number(text) * 100);
  return bps <= 10000 ? bps : null;
}

export function nextRate(person: Pick<Person, "rates">, month: string) {
  return person.rates.map(rate => rate.month).filter(start => start > month).sort()[0];
}

type Series = { trend: Pick<Person["trend"][number], "month" | "commissionMinor" | "eligibleMinor">[] };

export function previewRates(person: Pick<Person, "rates"> & Series, month: string, bps: number) {
  const end = nextRate(person, month);
  return person.trend
    .filter(point => point.month >= month && (!end || point.month < end))
    .map(point => ({
      month: point.month,
      before: point.commissionMinor,
      // Apply one half-up rounding to the whole month's base, including large sen totals.
      after: Number((BigInt(point.eligibleMinor) * BigInt(bps) + 5000n) / 10000n),
    }));
}

export type Metric = "commissionMinor" | "eligibleMinor";

export function monthSeries(people: Series[], metric: Metric) {
  return (people[0]?.trend ?? []).map(({ month }) => {
    let total = 0;
    for (const person of people) {
      const point = person.trend.find(item => item.month === month);
      if (!point || (point[metric] === null && (point.eligibleMinor > 0 || people.length === 1))) {
        return { month, value: null };
      }
      total += point[metric] ?? 0;
    }
    return { month, value: total };
  });
}

const ringgit = new Intl.NumberFormat("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function money(minor: number | null) {
  if (minor === null) return "Needs rate";
  return (minor < 0 ? "−RM " : "RM ") + ringgit.format(Math.abs(minor) / 100);
}

export const monthName = (month: string) =>
  new Date(month + "-01T00:00:00Z").toLocaleDateString("en-GB", {
    month: "long", year: "numeric", timeZone: "UTC",
  });

export function localDate(timestamp: string) {
  return new Date(timestamp).toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur",
  });
}

export const percentage = (bps: number | null) => bps === null ? "Needs rate" : bps / 100 + "%";


export function teamAmount(people: Person[], field: "commissionMinor" | "grossMinor" | "deliveryMinor") {
  return people.reduce((sum, { statement }) => sum + (statement[field] ?? 0), 0);
}
