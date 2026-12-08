import assert from "node:assert/strict";
import test from "node:test";
import { basicsIssues, canReturnToStep, editorBasicsIssues, flatProductInput, prepareBatch, productBasics, reviseBatch, runProductBatch, type BatchServices, type ProductBasics } from "../frontend/ui/merchant-product-wizard-model";
import type { Product } from "../frontend/ui/merchant-catalog-model";

test("product wizard permits earlier steps only and locks completed or saving batches", () => {
  assert.equal(canReturnToStep(3, 1), true);
  assert.equal(canReturnToStep(3, 2), true);
  assert.equal(canReturnToStep(2, 1), true);
  assert.equal(canReturnToStep(1, 2), false);
  assert.equal(canReturnToStep(2, 2), false);
  assert.equal(canReturnToStep(4, 1), false);
  assert.equal(canReturnToStep(3, 1, true), false);
});

test("batch prepares all drafts before publication and resumes without duplicating confirmed products", async () => {
  let sequence = 0;
  const batch = prepareBatch("Tarts", [{ ...basics, key: "one", file: null }, { ...basics, name: "Berry tart", key: "two", file: null }], true, () => String(++sequence));
  const calls: string[] = [];
  let fail = true;
  const services: BatchServices = {
    async create(input, token, key) {
      calls.push(`create:${key}`);
      return { id: key, ...input, status: "DRAFT", variants: [], imageRefs: [], version: 1,
        description: null, unitMinor: null, prepMinutes: null, cateringEnabled: true, cateringMinQuantity: 20 };
    },
    async upload() { throw new Error("No file is selected"); },
    async update(id, version, input, token, key) {
      calls.push(`${input.status}:${id}:${key}`);
      if (id === "5" && input.status === "LISTED" && fail) { fail = false; throw new Error("Network interrupted"); }
      return { id, ...input, variants: [], version: version + 1 } as Product;
    },
  };
  await assert.rejects(runProductBatch(batch, "csrf", services), /Network interrupted/);
  assert.deepEqual(calls, ["create:1", "DRAFT:1:3", "create:5", "DRAFT:5:7", "LISTED:1:4", "LISTED:5:8"]);
  assert.equal(batch.entries.filter(entry => entry.prepared).length, 2);
  assert.equal(batch.entries.filter(entry => entry.published).length, 1);
  await runProductBatch(batch, "csrf", services);
  assert.deepEqual(calls.slice(6), ["LISTED:5:8"]);
  assert.equal(batch.entries.every(entry => entry.published), true);
});

const basics: ProductBasics = { name: "Lemon tart", price: "7.50", description: "", cateringEnabled: true, cateringMinQuantity: "20", prepMinutes: "0" };

test("catering opt-out skips its hidden minimum and preserves the toggle in saves", () => {
  const excluded = { ...basics, cateringEnabled: false, cateringMinQuantity: "" };
  assert.deepEqual(basicsIssues(excluded), {});
  const input = flatProductInput(excluded, "Tarts", "LISTED", []);
  assert.equal(input.cateringEnabled, false);
  assert.equal(Object.hasOwn(input, "cateringMinQuantity"), false);
  assert.ok(basicsIssues({ ...excluded, cateringEnabled: true }).cateringMinQuantity);
  assert.equal(flatProductInput({ ...basics, cateringMinQuantity: "35" }, "Tarts", "DRAFT", []).cateringMinQuantity, 35);
});

test("product basics require a valid name, price, whole minimum and preparation time", () => {
  assert.deepEqual(basicsIssues(basics), {});
  assert.deepEqual(Object.keys(basicsIssues({ ...basics, name: " ", price: "1.999", cateringMinQuantity: "0", prepMinutes: "10081" })),
    ["name", "price", "cateringMinQuantity", "prepMinutes"]);
  assert.deepEqual(basicsIssues({ ...basics, cateringMinQuantity: "1", prepMinutes: "10080" }), {});
  assert.ok(basicsIssues({ ...basics, cateringMinQuantity: "1.5" }).cateringMinQuantity);
  assert.ok(basicsIssues({ ...basics, cateringMinQuantity: "1000" }).cateringMinQuantity);
  assert.ok(basicsIssues({ ...basics, description: "x".repeat(2001) }).description);
});

test("correcting a rejected photo retains draft identity but rotates keys for changed writes", () => {
  let counter = 0;
  const oldFile = new File(["invalid photo"], "old.png", { type: "image/png" });
  const batch = prepareBatch("Tarts", [{ ...basics, key: "one", file: oldFile }], true, () => String(++counter));
  batch.entries[0].product = { id: "created", name: "Lemon tart", category: "Tarts", status: "DRAFT", variants: [], imageRefs: [], version: 1,
    description: null, cateringEnabled: true, cateringMinQuantity: 20, unitMinor: null, prepMinutes: null };
  const corrected = reviseBatch(batch, "Tarts", [{ ...batch.entries[0].row, file: null }], true, () => String(++counter));
  assert.equal(corrected.entries[0].product?.id, "created");
  assert.equal(corrected.entries[0].keys.create, "1");
  assert.notEqual(corrected.entries[0].keys.photo, "2");
  assert.notEqual(corrected.entries[0].keys.save, "3");
  assert.equal(corrected.entries[0].row.file, null);
  corrected.entries[0].published = true;
  assert.throws(() => reviseBatch(corrected, "Cakes", [corrected.entries[0].row], true, () => "next"), /published/);
});

test("existing unpriced drafts can save or archive without creating a price, but cannot publish", () => {
  const product: Product = { id: "custom-cake", name: "Custom cake", category: "Cakes", status: "DRAFT", variants: [], imageRefs: [], version: 1,
    description: null, cateringEnabled: true, cateringMinQuantity: 20, unitMinor: null, prepMinutes: null };
  const fields = { ...basics, name: product.name, price: "" };
  assert.deepEqual(editorBasicsIssues(product, fields, "DRAFT", "Cakes"), {});
  assert.deepEqual(editorBasicsIssues(product, fields, "ARCHIVED", "Cakes"), {});
  assert.equal(flatProductInput(fields, "Cakes", "DRAFT", []).unitMinor, null);
  assert.ok(editorBasicsIssues(product, fields, "LISTED", "Cakes").price);
  assert.ok(editorBasicsIssues({ ...product, unitMinor: 750 }, fields, "DRAFT", "Cakes").price);
  assert.ok(basicsIssues(fields).price, "new products still require a price");
});

test("older product receipts recover only an unambiguous price and preserve preparation time", () => {
  const oldProduct = { id: "legacy", name: "Lemon tart", category: "Tarts", status: "DRAFT" as const, imageRefs: [], version: 1,
    variants: [{ id: "option", productId: "legacy", name: "Standard", flavour: "Lemon", unitMinor: 750, prepMinutes: 60, available: true }] };
  assert.deepEqual(productBasics(oldProduct), { name: "Lemon tart", price: "7.50", description: "", cateringEnabled: true, cateringMinQuantity: "20", prepMinutes: "60" });
  assert.equal(productBasics({ ...oldProduct, unitMinor: null }).price, "", "an explicit null must not be overwritten");
  assert.equal(productBasics({ ...oldProduct, variants: [...oldProduct.variants, { ...oldProduct.variants[0], id: "second" }] }).price, "");
  assert.equal(productBasics({ ...oldProduct, variants: [] }).price, "");
});
