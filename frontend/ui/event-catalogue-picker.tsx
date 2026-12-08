"use client";

import { useEffect, useMemo, useState } from "react";
import type { components } from "../contracts/standard-v1";
import { readStandard } from "./standard-api";
import { money } from "./standard-model";
import { cateringQuantityIssue, type CateringSelection } from "./event-model";
import { Icon } from "./icons";
import { useLoadingToast } from "./loading-toast";
import { ErrorMessage } from "./error-message";

type Product = components["schemas"]["Product"];
const pageSize = 6;

export function CateringCataloguePicker({ selections, onChange }: {
  selections: CateringSelection[];
  onChange: (selections: CateringSelection[]) => void;
}) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState("");
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const [touched, setTouched] = useState<Set<string>>(new Set());
  useLoadingToast(loading, "Loading catering products…");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setFailure("");
      try {
        const items: Product[] = [];
        const cursors = new Set<string>();
        let cursor: string | null = null;
        do {
          const query = new URLSearchParams({ limit: "100" });
          if (cursor) query.set("cursor", cursor);
          const page = await readStandard<"listCatalog">("catalog?" + query, controller.signal);
          items.push(...page.items);
          cursor = page.nextCursor;
          if (cursor && cursors.has(cursor)) throw new Error("The catalogue changed while loading. Try again.");
          if (cursor) cursors.add(cursor);
        } while (cursor && !controller.signal.aborted);
        if (!controller.signal.aborted) setProducts(items.filter(product => product.cateringEnabled && product.unitMinor !== null));
      } catch (error) {
        if (!controller.signal.aborted) setFailure(error instanceof Error ? error.message : "The catalogue could not be loaded.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  const results = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return products.filter(product => [product.name, product.category ?? "", product.description ?? ""].some(value => value.toLocaleLowerCase().includes(query)));
  }, [products, search]);
  const validSelection = selections.every(selection => !cateringQuantityIssue(selection));
  const estimatedMinor = selections.reduce((sum, item) => sum + (item.product.unitMinor ?? 0) * Number(item.quantity), 0);

  function add(product: Product) {
    if (selections.length >= 100 || selections.some(item => item.product.id === product.id)) return;
    onChange([...selections, { product, quantity: String(product.cateringMinQuantity) }]);
  }

  return <section className="event-request-card catering-picker" aria-labelledby="catering-menu-title">
    <header className="event-request-card-heading">
      <span className="event-request-number" aria-hidden="true"><Icon name="cake" size={19} /></span>
      <div><h2 id="catering-menu-title">Build your catering menu</h2><p>Choose from our shop catalogue, with catering quantities for your gathering.</p></div>
    </header>
    <p className="event-request-help">Each product has its own minimum quantity. You can also leave this section empty and request a custom menu below.</p>
    {failure && <><ErrorMessage key={attempt}>{failure}</ErrorMessage><div className="catering-catalogue-unavailable"><p>Products could not be loaded. Your event details are still available below.</p><button type="button" className="button-secondary" onClick={() => setAttempt(value => value + 1)}>Try loading products again</button></div></>}
    {!failure && !loading && <>
      {products.length ? <>
        <label className="catering-search" htmlFor="catering-product-search">Find a product
          <span><Icon name="search" size={18} /><input id="catering-product-search" type="search" value={search} onChange={event => { setSearch(event.target.value); setVisibleCount(pageSize); }} placeholder="Search products or categories" /></span>
        </label>
        <p className="catering-result-count" role="status">{results.length} {results.length === 1 ? "product" : "products"}{search.trim() ? " matching your search" : " available"}</p>
        <ul className="catering-product-list">
          {results.slice(0, visibleCount).map(product => {
            const selected = selections.some(item => item.product.id === product.id);
            return <li key={product.id} className="catering-product" data-selected={selected}>
              <div className="catering-product-image">{product.imageRefs[0] ? <img src={"/api/v1/catalog/media/" + product.imageRefs[0]} alt="" width={80} height={80} loading="lazy" /> : <Icon name="cake" size={27} />}</div>
              <div className="catering-product-copy"><span>{product.category}</span><h3>{product.name}</h3><p>{money(product.unitMinor!)} each <span>· Min. {product.cateringMinQuantity}</span></p></div>
              <button type="button" className="button-secondary catering-add" disabled={selected || selections.length >= 100} onClick={() => add(product)} aria-label={(selected ? "Added " : "Add ") + product.name}>{selected ? <><Icon name="check" size={16} /> Added</> : "Add"}</button>
            </li>;
          })}
        </ul>
        {!results.length && <p className="catering-empty">No products match this search. Try another name or category.</p>}
        {visibleCount < results.length && <button type="button" className="button-quiet catering-show-more" onClick={() => setVisibleCount(count => count + pageSize)}>Show more products</button>}
      </> : <p className="catering-empty">Our catering catalogue is being prepared. Tell us about your preferred menu in the details below.</p>}
    </>}
    {selections.length > 0 && <div className="catering-selection">
      <div className="catering-selection-heading"><h3>Your menu</h3><span>{selections.length} selected</span></div>
      <ul className="catering-selected-list">{selections.map(selection => {
        const { product, quantity } = selection;
        const issue = touched.has(product.id) ? cateringQuantityIssue(selection) : null;
        return <li key={product.id}>
          <div><strong>{product.name}</strong><small>{money(product.unitMinor!)} each · Minimum {product.cateringMinQuantity} units</small></div>
          <label htmlFor={"catering-quantity-" + product.id}>Quantity
            <input id={"catering-quantity-" + product.id} type="number" inputMode="numeric" min={product.cateringMinQuantity} max={999} step={1} required value={quantity} aria-invalid={!!issue} aria-describedby={issue ? "catering-issue-" + product.id : undefined}
              onBlur={() => setTouched(previous => new Set(previous).add(product.id))}
              onChange={event => onChange(selections.map(item => item.product.id === product.id ? { ...item, quantity: event.target.value } : item))} />
          </label>
          <button type="button" className="button-quiet catering-remove" aria-label={"Remove " + product.name} onClick={() => onChange(selections.filter(item => item.product.id !== product.id))}><Icon name="close" size={18} /></button>
          {issue && <p id={"catering-issue-" + product.id} className="catering-quantity-error">{issue}</p>}
        </li>;
      })}</ul>
      <div className="catering-estimate"><span>Estimated product total</span><strong>{validSelection ? money(estimatedMinor) : "Check quantities"}</strong></div>
      <p className="event-request-help">Quantities are units of each product, separate from your guest count. This is an estimate; the merchant’s quote confirms the final menu, services and price.</p>
    </div>}
  </section>;
}
