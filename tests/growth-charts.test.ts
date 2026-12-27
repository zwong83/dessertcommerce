import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GrowthCharts } from "../frontend/ui/sales-growth-charts";
import type { GrowthBucket, GrowthInterval, GrowthPerson } from "../frontend/ui/sales-growth-model";

const january: GrowthBucket = {
  from: "2026-01-01", to: "2026-01-31", previousFrom: "2025-12-01", previousTo: "2025-12-31",
  normalMinor: 7500, cateringMinor: 2500, previousMinor: 5000, count: 2, previousCount: 1, targetMinor: null,
};
const february: GrowthBucket = {
  from: "2026-02-01", to: "2026-02-28", previousFrom: "2026-01-01", previousTo: "2026-01-31",
  normalMinor: 1250, cateringMinor: 3750, previousMinor: 10000, count: 2, previousCount: 2, targetMinor: null,
};

function person(id: string, ...points: GrowthBucket[]): GrowthPerson {
  return {
    id, code: id, displayName: id, active: true, joined: true, version: 1, targets: [],
    points, totals: points.at(-1)!,
  };
}

function render(people: GrowthPerson[], detail = false, interval: GrowthInterval = "month") {
  return renderToStaticMarkup(createElement(GrowthCharts, { people, interval, detail }));
}

test("overview sales mix uses the selected totals, even for month-over-month trends", () => {
  const html = render([person("a", january, february), person("b", january, february)]);
  for (const text of ["Sales mix", "Share of referred sales", "Normal orders", "RM 25.00", "25%",
    "Catering", "RM 75.00", "75%"]) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /Period breakdown|Sales by order type/);
});

test("growth points expose both series for each month and initially select the latest", () => {
  const html = render([person("a", january, february), person("b", january, february)]);
  for (const text of ["Sales growth", "MYR", "Selected period", "Comparison",
    "Jan 2026 · RM 200.00 compared with Dec 2025 · RM 100.00",
    "Feb 2026 · RM 100.00 compared with Jan 2026 · RM 200.00",
    "vs Jan 2026 · RM 200.00", "50.0%"]) assert.ok(html.includes(text), text);
  assert.equal(html.match(/aria-pressed="true"/g)?.length, 1);
});

test("sales performance separates each order type and compares revenue by period", () => {
  const html = render([person("a", january, february)], true);
  for (const text of ["Sales growth", "Sales by order type", "Period breakdown", "Normal orders",
    "Catering", "Total sales", "Comparison", "Growth"]) assert.ok(html.includes(text), text);
  const rows = html.match(/<tbody>(.*?)<\/tbody>/)?.[1].replaceAll(/<[^>]+>/g, " ").replaceAll(/\s+/g, " ").trim();
  assert.equal(rows, "Jan 2026 RM 75.00 RM 25.00 RM 100.00 RM 50.00 +100.0% " +
    "Feb 2026 RM 12.50 RM 37.50 RM 50.00 RM 100.00 −50.0%");
  assert.doesNotMatch(html, /Sales mix/);
});

test("a single custom day without sales has no growth rate or fabricated order mix", () => {
  const day = person("a", {
    from: "2026-03-01", to: "2026-03-01", previousFrom: "2026-02-28", previousTo: "2026-02-28",
    normalMinor: 0, cateringMinor: 0, previousMinor: 0, count: 0, previousCount: 0, targetMinor: null,
  });
  for (const detail of [true, false]) {
    const html = render([day], detail, "custom");
    assert.ok(html.includes("1 Mar 2026 · RM 0.00 compared with 28 Feb 2026 · RM 0.00"));
    assert.ok(html.includes("—"));
    assert.doesNotMatch(html, /NaN|Infinity|100%<|[+−]0.0%/);
    if (detail) assert.ok(html.includes("Period breakdown"));
  }
});

test("quarterly sales compare named quarters across calendar years", () => {
  const quarter = person("a", {
    ...january, to: "2026-03-31", previousFrom: "2025-10-01", previousTo: "2025-12-31",
  });
  const html = render([quarter], true, "quarter");
  assert.ok(html.includes("Q1 ’26 · RM 100.00 compared with Q4 ’25 · RM 50.00"), "Quarter labels");
});
