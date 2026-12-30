import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { components } from "../frontend/contracts/standard-v1";
import { cartQueue } from "../frontend/ui/cart-quantity";
import { CartControls } from "../frontend/ui/cart-controls";
import { CheckoutReview } from "../frontend/ui/checkout-review";

type Cart = components["schemas"]["Cart"];
const cart: Cart = {
  version: 1, referenceSubtotalMinor: 2700,
  lines: ["a", "b"].map((variantId, i) => ({
    variantId, quantity: i ? 1 : 5, product: "Tart", variant: variantId, unitMinor: 450, available: true,
  })),
};

test("six units of two selections count as two cart items", () => {
  const html = renderToStaticMarkup(createElement(CartControls, { initialCart: cart, csrfToken: "test" }));
  assert.match(html, />2 items</);
  assert.doesNotMatch(html, /Cart updated|Updating cart/);
});

test("an old session cannot publish a late cart result, retry or send a queued quantity", async () => {
  for (const fails of [false, true]) {
    const controller = new AbortController();
    const calls: string[] = [];
    let finish!: () => void;
    const barrier = new Promise<void>(resolve => { finish = resolve; });
    const edit = cartQueue(cart, async id => {
      calls.push("write " + id);
      await barrier;
      if (fails) throw new Error("aborted");
      return { cart, conflict: false };
    }, async () => { calls.push("reload"); return cart; }, (_, saving) => {
      calls.push(saving ? "preview" : "saved");
    });
    const first = edit("a", 7, controller.signal);
    await edit("b", 2, controller.signal);
    controller.abort();
    finish();
    await first;
    assert.deepEqual(calls, ["preview", "write a", "preview"]);
  }
});

test("rapid taps keep the latest quantities and serialize writes across different items", async () => {
  const writes: [string, number, number][] = [];
  let saved = cart;
  let visible = cart;
  let pending = false;
  const edit = cartQueue(cart, async (id, quantity, version) => {
    writes.push([id, quantity, version]);
    const lines = saved.lines.map(line => line.variantId === id ? { ...line, quantity } : line).filter(line => line.quantity);
    saved = { lines, version: version + 1, referenceSubtotalMinor: lines.reduce((n, line) => n + line.quantity * 450, 0) };
    return { cart: saved, conflict: false };
  }, async () => cart, (current, saving) => { visible = current; pending = saving; });
  const first = edit("a", 6);
  void edit("a", 7);
  void edit("a", 8);
  void edit("b", 0);
  assert.equal(visible.referenceSubtotalMinor, 3600);
  assert.equal(visible.lines.length, 1);
  assert.equal(pending, true);
  assert.equal(writes.length, 1);
  await first;
  assert.deepEqual(writes, [["a", 6, 1], ["a", 8, 2], ["b", 0, 3]]);
  assert.equal(pending, false);
  assert.deepEqual(visible, saved);
});

test("conflicts and failed saves discard speculative quantities and surface a warning", async () => {
  for (const conflict of [true, false]) {
    let visible = cart;
    let warning: string | undefined;
    const current = { ...cart, version: 4 };
    const edit = cartQueue(cart, async () => {
      if (!conflict) throw new Error("offline");
      return { cart: current, conflict };
    }, async () => current, (snapshot, _, error) => { visible = snapshot; warning = error; });
    const first = edit("a", 4);
    void edit("b", 0);
    await first;
    assert.deepEqual(visible, current);
    assert.ok(warning);
  }
});

type Review = components["schemas"]["CheckoutReview"];
function review(changes: Partial<Review>) {
  const data: Review = {
    reviewId: "review", cartVersion: 1, contactName: "Mei", phone: "123", notificationEmail: null,
    expiresAt: "2027-01-01T01:10:00Z", requestedHandoffAt: "2027-01-02T04:00:00Z",
    address: null, pickupDisplay: "Shop", fulfilment: "PICKUP", instructions: "Collect here.",
    items: cart.lines.map(line => ({ ...line, flavour: "Standard" })),
    subtotalMinor: 2700, feeMinor: 0, totalMinor: 2700, eligible: true, alternatives: [],
    termsVersion: "1", termsText: "Test terms", lineIssues: [], paymentMethods: ["DUITNOW", "CASH"],
    ...changes,
  };
  return renderToStaticMarkup(createElement(CheckoutReview, {
    data, busy: false, expired: false, onEdit() {}, onSubmit() {},
  }));
}

test("checkout labels contact and pickup, shows the amount and requires payment and terms", () => {
  const html = review({});
  for (const text of ["Pickup point", "Phone", "Date", "Time", "MYT", "Order summary", "27.00", "Cash at pickup", "DuitNow", "Submit order"])
    assert.ok(html.includes(text));
  assert.match(html, /type="checkbox" required/);
  assert.doesNotMatch(html, /type="submit" disabled/);
  const delivery = review({ fulfilment: "MERCHANT_LALAMOVE", feeMinor: null, totalMinor: null, pickupDisplay: null });
  assert.match(delivery, /Awaiting shop quote/);
  assert.match(delivery, /Pending fee/);
});

test("unavailable checkout keeps a visible reason, suggested times when provided and a disabled submit", () => {
  const blocked = { eligible: false, paymentMethods: [] };
  const html = review(blocked);
  assert.match(html, /This time is unavailable/);
  assert.match(html, /Change date or time/);
  assert.match(html, /type="submit" disabled/);
  assert.doesNotMatch(html, /name="payment"/);
  assert.match(review({ ...blocked, alternatives: ["2027-01-03T04:00:00Z"] }), /3 Jan 2027/);
  assert.match(review({ ...blocked, lineIssues: [{ variantId: "a", reason: "UNAVAILABLE" }] }), /Edit cart/);
});
