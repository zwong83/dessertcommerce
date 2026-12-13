import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CartControls } from "../frontend/ui/cart-controls";
import { productLabel } from "../frontend/ui/product-label";

function renderCart(variant: string) {
  return renderToStaticMarkup(createElement(CartControls, {
    csrfToken: "synthetic-token",
    initialCart: { version: 1, referenceSubtotalMinor: 500, lines: [{
      variantId: "sku", quantity: 1, product: "Lemon Tart", variant, unitMinor: 500, available: true,
    }] },
  }));
}

test("cart hides a duplicate internal product label but retains distinct legacy offerings", () => {
  assert.doesNotMatch(renderCart("Lemon Tart"), /class="cart-item-variant"/);
  assert.match(renderCart("Box of 6"), /class="cart-item-variant">Box of 6<\//);
});

test("checkout and order labels deduplicate names while preserving historic flavour details", () => {
  assert.equal(productLabel("Lemon Tart", "Lemon Tart", "Lemon Tart"), "Lemon Tart");
  assert.equal(productLabel("Lemon Tart", " lemon  tart ", "Lemon"), "Lemon Tart · Lemon");
  assert.equal(productLabel("Lemon Tart", "Box of 6", "Lemon"), "Lemon Tart · Box of 6 · Lemon");
});

test("new single-price products hide their synthetic Standard flavour only", () => {
  assert.equal(productLabel("Lemon Tart", "Lemon Tart", "Standard"), "Lemon Tart");
  assert.equal(productLabel("Lemon Tart", "Box of 6", "Standard"), "Lemon Tart · Box of 6 · Standard");
  assert.equal(productLabel("Lemon Tart", "Lemon Tart", "Lemon"), "Lemon Tart · Lemon");
});
