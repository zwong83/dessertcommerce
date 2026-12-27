import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SalesFilters, SalesMetrics, SalesRanking } from "../frontend/ui/sales-performance";
import { SalesTargets } from "../frontend/ui/sales-targets";
import assert from "node:assert/strict";
import { combine, dateRange, growth, income, parseTarget, type GrowthBucket } from "../frontend/ui/sales-growth-model";

export const bucket: GrowthBucket = {
  from: "2026-06-01", to: "2026-11-30", previousFrom: "2025-12-01", previousTo: "2026-05-31",
  normalMinor: 200, cateringMinor: 400, previousMinor: 500, previousCount: 1, count: 2, targetMinor: 900,
};

test("sales and growth are independent from rates, summing each base before comparison", () => {
  const combined = combine([bucket, { ...bucket, normalMinor: 400, previousMinor: 200 }]);
  assert.equal(income(combined), 1400);
  assert.equal(growth(income(combined), combined.previousMinor), "+100.0%");
  assert.equal(combined.count, 4);
  assert.equal(combined.targetMinor, 1800);
  assert.equal(combine([bucket, { ...bucket, targetMinor: null }]).targetMinor, null);
  assert.equal(growth(230, 0), "—");
  assert.equal(growth(0, 0), "—");
  assert.equal(growth(100, 100), "0.0%");
  assert.equal(growth(67, 100), "−33.0%");
});

test("MYT ranges and exact monthly target inputs", () => {
  assert.equal(dateRange(bucket.from, bucket.to), "Jun – Nov 2026");
  assert.equal(dateRange("2024-02-01", "2024-02-29"), "Feb 2024");
  assert.equal(dateRange("2026-05-04", "2026-05-12"), "4 – 12 May 2026");
  assert.equal(parseTarget("12000.05"), 1200005);
  assert.equal(parseTarget("0"), 0);
  for (const invalid of ["", ".","1.999","-1","1e2","1000000000"]) assert.equal(parseTarget(invalid), null);
});

const mei = {
  id: "mei", displayName: "Mei Chan", code: "MEI26", joined: true, active: true, version: 1,
  totals: bucket, points: [bucket], targets: [{ month: "2026-10", amountMinor: 150000 }],
};
const report = { ...bucket, today: "2026-12-22", people: [mei] };
test("performance views show actual dates, gross sales including delivery and a zero baseline", () => {
  const view = renderToStaticMarkup(createElement(SalesFilters, {
    report, query: { interval: "month", comparison: "previous" }, change() {},
  }));
  for (const label of ["Daily","Weekly","Monthly","Quarterly","Yearly","Custom","Month over month","Jun – Nov 2026"]) {
    assert.ok(view.includes(label), label);
  }
  const metrics = renderToStaticMarkup(createElement(SalesMetrics, { totals: bucket }));
  for (const label of ["RM 6.00","+20.0%","66.7%"]) assert.ok(metrics.includes(label), label);
  const ranks = renderToStaticMarkup(createElement(SalesRanking, { people: [mei], teamSales: 1200 }));
  assert.match(ranks, /50.0%/);
});

test("only the merchant can edit targets", () => {
  const props = { people: [mei], month: "2026-11", csrfToken: "secret", refresh() {}, pending: false };
  const mine = renderToStaticMarkup(createElement(SalesTargets, { ...props, admin: false }));
  assert.match(mine, /RM 1,500.00/);
  assert.doesNotMatch(mine, /Save target|secret|<form/);
  const admin = renderToStaticMarkup(createElement(SalesTargets, { ...props, admin: true }));
  assert.match(admin, /Save target/);
});
