import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { command } from "../frontend/ui/commission-actions";
import { CommissionCharts } from "../frontend/ui/commission-charts";
import { money, monthSeries, parseRate, previewRates, type CommissionReport, type Person } from "../frontend/ui/commission-model";
import { CommissionView } from "../frontend/ui/commission-report";
import { CopyLink } from "../frontend/ui/commission-statement";
import { SalesWorkspace } from "../frontend/ui/sales-workspace";

test("COM-04/05 previews the effective months in sen through the next scheduled rate", () => {
  assert.equal(parseRate("0"), 0);
  assert.equal(parseRate("9.99"), 999);
  assert.equal(parseRate("100.00"), 10000);
  for (const invalid of ["", "-1", "100.01", "5.005", "1e1"]) assert.equal(parseRate(invalid), null);
  const trend = [
    { month: "2026-10", eligibleMinor: 12345, commissionMinor: null },
    { month: "2026-11", eligibleMinor: 10, commissionMinor: null },
    { month: "2026-12", eligibleMinor: 950000, commissionMinor: 38000 },
    { month: "2027-01", eligibleMinor: 190000, commissionMinor: 11400 },
  ];
  const rates = [{ month: "2027-01", rateBps: 600 }];
  assert.deepEqual(previewRates({ trend, rates }, "2026-11", 500), [
    { month: "2026-11", before: null, after: 1 },
    { month: "2026-12", before: 38000, after: 47500 },
  ]);
});

test("COM-01 trend totals keep missing commission separate from a true zero", () => {
  const mei = { trend: [
    { month: "2026-11", eligibleMinor: 100, commissionMinor: null },
    { month: "2026-12", eligibleMinor: 950000, commissionMinor: 47500 },
  ] };
  const arif = { trend: [
    { month: "2026-11", eligibleMinor: 200, commissionMinor: 0 },
    { month: "2026-12", eligibleMinor: 650000, commissionMinor: 29250 },
  ] };
  assert.deepEqual(monthSeries([mei, arif], "commissionMinor"), [
    { month: "2026-11", value: null },
    { month: "2026-12", value: 76750 },
  ]);
  assert.deepEqual(monthSeries([mei, arif], "eligibleMinor"), [
    { month: "2026-11", value: 300 },
    { month: "2026-12", value: 1600000 },
  ]);
  assert.equal(money(null), "Needs rate");
  assert.equal(money(0), "RM 0.00");
  assert.equal(money(-1000), "−RM 10.00");
});

function report(): CommissionReport {
  const month = "2026-12";
  const person: Person = {
    id: "abc", displayName: "Mei Tan", active: true, joined: true, code: "MEI26", version: 1,
    rates: [{ month, rateBps: 500 }],
    trend: [
      { month: "2026-11", eligibleMinor: 400000, commissionMinor: 20000, rateBps: 500, status: "PAID" },
      { month, eligibleMinor: 950000, commissionMinor: 47500, rateBps: 500, status: "REVIEW" },
    ],
    statement: {
      month, status: "REVIEW", grossMinor: 1000000, deliveryMinor: 50000, eligibleMinor: 950000,
      rateBps: 500, commissionMinor: 47500, adjustmentMinor: -1000, payableMinor: 46500,
      paidAt: null, paymentReference: null, reviewToken: "review-secret", issues: [],
      adjustments: [{ month: "2026-11", references: ["O-1106"], rateBps: 500, amountMinor: -1000 }],
      lines: [
        { kind: "CATERING", reference: "C-1208", grossMinor: 800000, deliveryMinor: 40000, eligibleMinor: 760000,
          completedAt: "2026-12-07T16:00:00Z", status: "EARNED", reason: null },
        { kind: "STANDARD", reference: "O-1218", grossMinor: 200000, deliveryMinor: 10000, eligibleMinor: 190000,
          completedAt: "2026-12-18T03:00:00Z", status: "EARNED", reason: null },
        { kind: "CATERING", reference: "C-0114", grossMinor: 100000, deliveryMinor: 0, eligibleMinor: 0,
          completedAt: null, status: "PENDING", reason: "Deposit only" },
      ],
    },
  };
  return { month, currentMonth: "2027-01", people: [person] };
}

test("COM-01/03 personal charts show exact values and exclude pending sales from the mix", () => {
  const html = renderToStaticMarkup(createElement(CommissionCharts, { report: report(), admin: false, onMonth() {} }));
  for (const text of ["Monthly trend", "Trend metric", "View monthly figures", "November 2026 · RM 200.00",
    "137.5% vs Nov", "Sales mix", "80%", "RM 7,600.00", "20%", "RM 1,900.00"]) assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /Team comparison|Commission status|NaN/);
});

test("COM-09 team charts compare earned commission and separate approved, paid and review amounts", () => {
  const data = report();
  const person = data.people[0];
  data.people.push({ ...person, id: "b", displayName: "Arif Lim", code: "ARIF26",
    statement: { ...person.statement, status: "APPROVED", commissionMinor: 29250 } });
  const html = renderToStaticMarkup(createElement(CommissionCharts, { report: data, admin: true, onMonth() {} }));
  for (const text of ["Team comparison", "Commission status", "Arif Lim", "Awaiting review",
    "Approved, unpaid", "Paid", "RM 767.50 total", "RM 292.50"]) assert.ok(html.includes(text), text);
});

function renderReport(initial: CommissionReport, admin: boolean) {
  return renderToStaticMarkup(createElement(CommissionView, {
    initial, admin, csrfToken: "csrf-secret", onMonth() {}, refresh() {}, pending: false,
  }));
}

test("the workspace keeps personnel and management controls out of personal sales", () => {
  const initial = report();
  const point = { from: "2026-11-01", to: "2026-11-30", previousFrom: "2026-10-01", previousTo: "2026-10-31",
    normalMinor: 1000, cateringMinor: 8000, previousMinor: 4500, count: 5, previousCount: 2, targetMinor: null };
  const person = { ...initial.people[0], totals: point, points: [point], targets: [] };
  const data = { ...point, today: "2026-12-15", people: [person] };
  const base = { initial, data, pending: false, csrfToken: "secret", navigate() {}, refresh() {},
    view: "overview" as const, query: { interval: "month" as const, comparison: "previous" as const } };
  const mine = renderToStaticMarkup(createElement(SalesWorkspace, { ...base, admin: false }));
  for (const label of ["My sales &amp; commission", "My targets", "My commission", "Sales growth", "Copy link", "RM 90.00"]) {
    assert.ok(mine.includes(label), label);
  }
  assert.doesNotMatch(mine, /All salespeople|Sales team|Sales by salesperson|Save target|secret/);
  const referral = renderToStaticMarkup(createElement(SalesWorkspace, { ...base, admin: false, view: "referral" }));
  assert.match(referral, /Share my referral/);
  assert.match(referral, /Referral code.*MEI26.*aria-label="Copy code".*aria-label="Copy link"/);
  assert.doesNotMatch(referral, /\/r\/MEI26|<textarea/);
  assert.doesNotMatch(referral, /Invite salesperson|secret/);
  const team = renderToStaticMarkup(createElement(SalesWorkspace, { ...base, admin: true }));
  assert.doesNotMatch(team, /My referral/);
  assert.match(team, /Sales by salesperson/);
  data.people.push({ ...person, id: "another", displayName: "Other person" });
  const denied = renderToStaticMarkup(createElement(SalesWorkspace, { ...base, admin: false }));
  assert.doesNotMatch(denied, /Other person|Sales growth|RM 90.00/);
});

test("private setup keeps the merchant invitation separate from referral sharing", () => {
  const html = renderToStaticMarkup(createElement(CopyLink, { path: "/sales/join#token=test" }));
  assert.match(html, /Private setup link.*\/sales\/join#token=test.*Copy link/);
  assert.doesNotMatch(html, /Referral code|Copy code|Share link/);
});

test("COM-01/02/08/10 personal dashboard reconciles MYT sales and corrections without merchant controls", () => {
  const data = report();
  data.people[0].statement.paymentReference = "private-ref";
  const html = renderReport(data, false);
  for (const text of ["My commission", "Statement month", "RM 475.00", "−RM 10.00", "RM 465.00",
    "8 Dec 2026", "O-1106", "Deposit only", "Filter sales", "Copy code", "Copy link", "Referral code"]) {
    assert.ok(html.includes(text), text);
  }
  assert.doesNotMatch(html, /private-ref|review-secret|csrf-secret|Rate schedule|Approve statement|Team comparison|Record payment/);
});

test("COM-04/06/09 merchant controls match statement and membership state", () => {
  const data = report();
  const person = data.people[0];
  const review = renderReport(data, true);
  for (const text of ["Sales team", "Invite salesperson", "Rate schedule", "Save rate", "Suspend", "Approve statement"]) {
    assert.ok(review.includes(text), text);
  }
  assert.doesNotMatch(review, /Record payment|review-secret/);
  person.statement.issues.push("Missing fee");
  assert.doesNotMatch(renderReport(data, true), /Approve statement/);
  person.statement.issues = [];
  person.joined = false;
  assert.match(renderReport(data, true), /New setup link/);
  assert.doesNotMatch(renderReport(data, true), /Approve statement/);
  person.joined = true;
  person.active = false;
  person.statement.status = "APPROVED";
  assert.match(renderReport(data, true), /Reactivate/);
  assert.match(renderReport(data, true), /Record payment/);
  person.statement.status = "PAID";
  person.statement.paymentReference = "receipt 123";
  const paid = renderReport(data, true);
  assert.match(paid, /receipt 123/);
  assert.doesNotMatch(paid, /Approve statement|Record payment/);
  data.people = [];
  assert.match(renderReport(data, true), /Invite salesperson/);
  assert.doesNotMatch(renderReport(data, false), /Team commissions|My commission/);
});

test("COM-09 refreshing a report prevents approving against stale on-screen amounts", () => {
  const html = renderToStaticMarkup(createElement(CommissionView, {
    initial: report(), admin: true, csrfToken: "csrf-secret", onMonth() {}, refresh() {}, pending: true,
  }));
  assert.ok(!html.includes("Approve statement"), "Lock approval controls until the new report is available");
});

test("COM-06/09 invitation and payment requests send only the expected fields", () => {
  const form = new FormData();
  form.append("code", "mei26");
  form.append("name", " Mei Tan ");
  form.append("rate", "0");
  form.append("month", "2026-12");
  assert.deepEqual(command({ action: "create", month: "2027-01" }, form), {
    path: "admin/commissions/people",
    json: { code: "MEI26", displayName: "Mei Tan", month: "2026-12", rateBps: 0 },
  });
  const pay = { action: "pay", id: "abc", month: "2027-01" } as const;
  form.append("reference", " ");
  assert.throws(() => command(pay, form), /payment reference/);
  form.set("reference", " receipt 123 ");
  assert.deepEqual(command(pay, form), {
    path: "admin/commissions/people/abc/pay",
    json: { month: "2027-01", paymentReference: "receipt 123" },
  });
});
