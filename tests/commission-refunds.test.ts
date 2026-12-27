import assert from "node:assert/strict";
import test from "node:test";
import { refundReservation } from "../frontend/ui/merchant-settlement";

function reservation(delivery: string) {
  const form = new FormData();
  form.set("receipt", "receipt-id");
  form.set("amount", "20.05");
  form.set("delivery", delivery);
  form.set("reason", "Refund short delivery");
  return refundReservation(form, 4);
}

test("R8 reserve refund preserves unknown, zero, partial and full delivery in sen", () => {
  const base = { receiptId: "receipt-id", amountMinor: 2005, expectedVersion: 4, reason: "Refund short delivery" };
  assert.deepEqual(reservation(" "), base);
  assert.deepEqual(reservation("0"), { ...base, deliveryMinor: 0 });
  assert.deepEqual(reservation(" 2.01 "), { ...base, deliveryMinor: 201 });
  assert.deepEqual(reservation("20.05"), { ...base, deliveryMinor: 2005 });
});

test("R8 reject malformed or excessive delivery amounts before reserving", () => {
  for (const value of ["-1", "0.001", "20.06", "abc"]) {
    assert.throws(() => reservation(value), /delivery/i);
  }
});
