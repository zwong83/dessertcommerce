import assert from "node:assert/strict";
import test from "node:test";
import { shopOfferings } from "../frontend/ui/shop-product-model";
import type { components } from "../frontend/contracts/standard-v1";

type Product = components["schemas"]["Product"];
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
