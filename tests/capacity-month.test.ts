import assert from "node:assert/strict";
import test from "node:test";
import { capacityMonth } from "../frontend/ui/capacity-month";

const today = "2026-12-30";

test("production calendar requests only the days in the selected month", () => {
  for (const [month, lastDay] of [["2026-02", "28"], ["2028-02", "29"], ["2026-11", "30"], ["2027-01", "31"]]) {
    assert.deepEqual(capacityMonth(today, { month }), {
      from: month + "-01", to: month + "-" + lastDay, selected: month + "-01",
    });
  }
});

test("calendar follows day links and opens legacy range links in the starting month", () => {
  const legacy = { from: "2026-11-11", to: "2026-12-31" };
  assert.deepEqual(capacityMonth(today, legacy), {
    from: "2026-11-01", to: "2026-11-30", selected: "2026-11-01",
  });
  assert.equal(capacityMonth(today, { ...legacy, date: "2027-01-10" }).selected, "2027-01-10");
  assert.equal(capacityMonth(today, { month: "2026-12", date: "2026-12-04" }).selected, "2026-12-04");
});

test("calendar selects today in the current month and falls back safely on invalid dates", () => {
  for (const query of [{}, { month: "2026-12" }, { month: "2026-13", date: "2026-02-29" }]) {
    assert.deepEqual(capacityMonth(today, query), { from: "2026-12-01", to: "2026-12-31", selected: today });
  }
});
