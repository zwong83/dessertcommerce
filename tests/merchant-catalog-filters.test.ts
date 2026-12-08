import assert from "node:assert/strict";
import test from "node:test";
import { defaultCatalogueFilters, filterCatalogue, readCatalogue } from "../frontend/ui/merchant-catalog-filters";
import type { Product } from "../frontend/ui/merchant-catalog-model";

function product(id: string, name: string, category: string | null, price?: number): Product {
  return { id, name, category, status: "DRAFT", imageRefs: [], version: 1,
    description: "Made with chocolate", unitMinor: price ?? null, prepMinutes: 0, cateringEnabled: true, cateringMinQuantity: 20,
    variants: price === undefined ? [] : [{ id: `variant-${id}`, productId: id,
      name: "Box of 6", flavour: "Chocolate", unitMinor: price, prepMinutes: 0, available: true }] };
}
const tart = { ...product("1", "Christmas Tart", "Christmas", 700), imageRefs: ["photo"] };
const cake = product("2", "Whole Cake", "Cakes");
const choux = { ...product("3", "Mini Choux", "Desserts", 500), status: "LISTED" as const };
const products = [tart, cake, choux];

test("catalogue search combines product, category and description with publication filters", () => {
  const filters = { ...defaultCatalogueFilters, search: "  CHOCOLATE  made Christmas ", category: "Christmas", status: "DRAFT" as const };
  assert.deepEqual(filterCatalogue(products, filters), [tart]);
  assert.deepEqual(filterCatalogue(products, { ...filters, category: "Desserts" }), []);
  assert.deepEqual(filterCatalogue(products, { ...filters, status: "LISTED" }), []);
  assert.deepEqual(filterCatalogue(products, { ...defaultCatalogueFilters, search: "Box of 6" }), []);
  assert.equal("photos" in defaultCatalogueFilters, false);
  assert.equal(filterCatalogue([...products, product("4", "No category", null)], defaultCatalogueFilters).length, 4);
});

test("catalogue sorting uses product price, puts unpriced products last, and never mutates source order", () => {
  const changed = { ...tart, unitMinor: 300 };
  const source = [cake, choux, changed];
  assert.deepEqual(filterCatalogue(source, { ...defaultCatalogueFilters, sort: "price-low" }), [changed, choux, cake]);
  assert.deepEqual(filterCatalogue(source, { ...defaultCatalogueFilters, sort: "price-high" }), [choux, changed, cake]);
  assert.deepEqual(filterCatalogue(source, { ...defaultCatalogueFilters, sort: "name-desc" }), [cake, choux, changed]);
  assert.deepEqual(source, [cake, choux, changed]);
});

test("search finds a product beyond the first API page and deduplicates overlapping pages", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async (url: string | URL | Request) => {
    const second = String(url).includes("cursor=");
    return Response.json(second ? { items: [tart, choux], nextCursor: null } : { items: [tart, cake], nextCursor: "next+page" });
  });
  const all = await readCatalogue(new AbortController().signal);
  assert.equal(all.length, 3);
  assert.deepEqual(filterCatalogue(all, { ...defaultCatalogueFilters, search: "choux" }), [choux]);
  assert.match(String(fetch.mock.calls[1].arguments[0]), /cursor=next%2Bpage/);
});

test("natural name order preserves case/accent ties and zero-price products in every direction", () => {
  const two = product("a", "Tart 2", null, 0);
  const sameName = product("b", "tárt 2", null, 0);
  const ten = product("c", "Tart 10", null, 100);
  const quotation = product("d", "Tart 1", null);
  const source = [ten, sameName, quotation, two];
  const sorted = (sort: typeof defaultCatalogueFilters.sort) => filterCatalogue(source, { ...defaultCatalogueFilters, sort });
  assert.deepEqual(sorted("name"), [quotation, two, sameName, ten]);
  assert.deepEqual(sorted("name-desc"), [ten, two, sameName, quotation]);
  assert.deepEqual(sorted("price-low"), [two, sameName, ten, quotation]);
  assert.deepEqual(sorted("price-high"), [ten, two, sameName, quotation]);
  assert.deepEqual(source, [ten, sameName, quotation, two]);
});

test("an incomplete, repeating or cancelled catalogue load cannot silently return partial search results", async t => {
  let calls = 0;
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    calls += 1;
    return calls === 1 ? Response.json({ items: [tart], nextCursor: "next" })
      : Response.json({ message: "Unavailable" }, { status: 503 });
  });
  await assert.rejects(readCatalogue(new AbortController().signal), /Unavailable/);
  fetch.mock.mockImplementation(async () => Response.json({ items: [tart], nextCursor: "loop" }));
  await assert.rejects(readCatalogue(new AbortController().signal), /finish loading/);
  const controller = new AbortController();
  controller.abort();
  const before = fetch.mock.callCount();
  await assert.rejects(readCatalogue(controller.signal));
  assert.equal(fetch.mock.callCount(), before);
});
