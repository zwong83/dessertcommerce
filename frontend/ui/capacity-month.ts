import { isCalendarDate } from "./standard-model";

export type CalendarQuery = { month?: string; date?: string; from?: string };

function validDate(value: unknown): value is string {
  return isCalendarDate(value) && value >= "1000-01-01";
}

export function capacityMonth(today: string, query: CalendarQuery) {
  // Keep links from the old range picker and catering requests usable.
  const explicit = typeof query.month === "string" ? query.month + "-01" : "";
  const anchor = validDate(explicit) ? explicit : validDate(query.date) ? query.date
    : validDate(query.from) ? query.from : today;
  const month = anchor.slice(0, 7);
  const from = month + "-01";
  const to = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).toISOString().slice(0, 10);
  const selected = validDate(query.date) && query.date.startsWith(month) ? query.date
    : today.startsWith(month) ? today : from;
  return { from, to, selected };
}

export function formatCapacityDate(date: string) {
  return new Intl.DateTimeFormat("en-MY", {
    weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  }).format(new Date(date + "T12:00:00Z"));
}
