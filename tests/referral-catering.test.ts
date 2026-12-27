import assert from "node:assert/strict";
import test from "node:test";
import { extrasPayload, quotePayload, requestPayload } from "../frontend/ui/event-model";

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

function quote(deliveryFee: string) {
  return quotePayload(form({
    total: "8000", deliveryFee,
    setupReadyAt: "2026-12-20T10:00", eventStartAt: "2026-12-20T11:00",
    eventEndAt: "2026-12-20T13:00", teardownAt: "2026-12-20T14:00",
    windowStartAt: "2026-12-20T09:00", windowEndAt: "2026-12-20T15:00",
    depositDueAt: "2026-12-16T11:00", balanceDueAt: "2026-12-17T10:00",
    packageSummary: "Dessert package", serviceSummary: "Setup", extraChargeTerms: "As agreed",
    termsVersion: "test", staffCount: "2", assessmentNotes: "Crew and driver",
  }), [], Date.parse("2026-12-01T02:00:00Z"));
}

test("U3 · Catering quotes record delivery inside the total, including explicit zero", () => {
  assert.equal(quote("400.05").deliveryFeeMinor, 40005);
  assert.equal(quote("400.05").totalMinor, 800000);
  assert.equal(quote("0").deliveryFeeMinor, 0);
  assert.equal(quote("8000").deliveryFeeMinor, 800000);
  for (const fee of ["", "-1", "0.001", "8000.01"]) {
    assert.throws(() => quote(fee), /delivery/i);
  }
});

test("U6 · Each additional charge carries its selected classification", () => {
  const line = (kind: string) => extrasPayload(form({
    "item-a": "Extra", "amount-a": "15.05", "reason-a": "Customer request", "kind-a": kind,
  }), ["a"])[0];
  for (const kind of ["PRODUCT", "DELIVERY", "OTHER"]) {
    assert.deepEqual(line(kind), { kind, item: "Extra", amountMinor: 1505, reason: "Customer request" });
  }
  assert.throws(() => line(""), /charge type/);
  assert.throws(() => line("UNKNOWN"), /charge type/);
});

test("U1 · The submitted event request includes only a confirmed code and keeps the budget intact", () => {
  const request = form({
    eventDate: "2026-12-12", setupReadyAt: "09:00", startAt: "11:00", expectedEndAt: "13:00",
    line1: "1 Example Lane", city: "Test City", region: "Test Region", postcode: "50000",
    contactName: "Customer", phone: "+601112345678", budget: "2000", guestCount: "20",
    occasion: "Birthday", referralCode: "UNCONFIRMED",
  });
  const date = new Date("2026-12-01T02:00:00Z");
  const direct = requestPayload(request, date);
  assert.equal("referralCode" in direct, false);
  assert.deepEqual(requestPayload(request, date, [], "MEI26"), { ...direct, referralCode: "MEI26" });
});
