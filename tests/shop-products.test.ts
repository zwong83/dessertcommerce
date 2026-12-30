import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AddToCart } from "../frontend/ui/cart-controls";
import { shopCartQueue } from "../frontend/ui/cart-quantity";
import { shopOfferings } from "../frontend/ui/shop-product-model";
import type { components } from "../frontend/contracts/standard-v1";

type Product = components["schemas"]["Product"];

test("shop cards wait for the last write, including after a failed addition", async () => {
  const queue = shopCartQueue();
  const events: string[] = [];
  const first = queue.run(async () => {
    events.push("start");
    await Promise.resolve();
    events.push("saved");
  });
  const failed = queue.run(async () => { events.push("failed"); throw new Error("unavailable"); });
  const last = queue.run(async () => { events.push("last"); });
  assert.ok(queue.pending);
  await Promise.all([first, assert.rejects(failed, /unavailable/), last, queue.pending]);
  assert.deepEqual(events, ["start", "saved", "failed", "last"]);
  assert.equal(queue.pending, undefined);
});

test("a session change aborts active shop work and discards queued additions", async () => {
  const queue = shopCartQueue();
  const events: string[] = [];
  const inFlight = queue.run(async signal => {
    events.push("started");
    await new Promise<void>(resolve => signal.addEventListener("abort", () => resolve(), { once: true }));
    events.push("aborted");
  });
  const waiting = queue.run(async () => { events.push("stale"); });
  await Promise.resolve();
  queue.reset();
  assert.equal(queue.pending, undefined);
  await Promise.all([inFlight, waiting]);
  assert.deepEqual(events, ["started", "aborted"]);
});

test("each shop selection starts at one with a named quantity control and a quiet add button", () => {
  const html = renderToStaticMarkup(createElement(AddToCart, {
    name: "Tart · Small", variant: "small", csrfToken: "test", unitMinor: 450,
  }));
  assert.match(html, /aria-label="Decrease quantity of Tart · Small" disabled/);
  assert.match(html, /<output aria-label="Quantity of Tart · Small">1<\/output>/);
  assert.match(html, /aria-label="Increase quantity of Tart · Small"/);
  assert.match(html, /4\.50.*Add to cart/);
  assert.doesNotMatch(html, /Added to your cart|role="status"|Updating your cart/);
});

const product: Product = {
  id: "product", name: "Tart", category: "Desserts", status: "LISTED", version: 1,
  description: null, cateringEnabled: true, cateringMinQuantity: 20, prepMinutes: 0, unitMinor: 500, imageRefs: [],
  variants: [{ id: "offering", productId: "product", name: "Default", flavour: "Original", unitMinor: 500, prepMinutes: 0, available: true }],
};

test("shop shows one product price without exposing its internal SKU label", () => {
  assert.deepEqual(shopOfferings(product), [{ id: "offering", name: null, unitMinor: 500 }]);
});

test("shop preserves every available legacy offering and hides unavailable ones", () => {
  const legacy = { ...product, unitMinor: null, variants: [
    { ...product.variants[0], id: "small", name: "Small", unitMinor: 500 },
    { ...product.variants[0], id: "large", name: "Large", unitMinor: 800 },
    { ...product.variants[0], id: "retired", name: "Old", available: false },
  ] };
  assert.deepEqual(shopOfferings(legacy), [
    { id: "small", name: "Small", unitMinor: 500 },
    { id: "large", name: "Large", unitMinor: 800 },
  ]);
  assert.deepEqual(shopOfferings({ ...product, variants: [] }), []);
});

test("legacy offerings keep distinct flavours when their names are shared", () => {
  const legacy = { ...product, unitMinor: null, variants: [
    { ...product.variants[0], id: "oreo", name: "Cup", flavour: "Oreo" },
    { ...product.variants[0], id: "classic", name: "Cup", flavour: "Classic" },
  ] };
  assert.deepEqual(shopOfferings(legacy).map(item => item.name), ["Cup · Oreo", "Cup · Classic"]);
});
