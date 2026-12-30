"use client";

import { SetCartCount, ShopCartQueue } from "./cart-count";
import { cartQueue } from "./cart-quantity";
import { useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "./icons";
import { ErrorMessage } from "./error-message";
import { sessionFetch } from "./session-fetch";
import { distinctProductDetails } from "./product-label";
import type { components } from "../contracts/standard-v1";

type Cart = components["schemas"]["Cart"];
const maxQuantity = 999;
const currency = new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" });

function QuantityControl({ name, quantity, disabled, onChange }: {
  name: string;
  quantity: number;
  disabled: boolean;
  onChange: (quantity: number) => void;
}) {
  return <div className="cart-quantity" role="group" aria-label={`Quantity for ${name}`}>
    <button className="button-quiet" type="button" aria-label={`Decrease quantity of ${name}`}
      disabled={disabled || quantity <= 1} onClick={() => onChange(quantity - 1)}><Icon name="minus" size={18} /></button>
    <output aria-label={`Quantity of ${name}`}>{quantity}</output>
    <button className="button-quiet" type="button" aria-label={`Increase quantity of ${name}`}
      disabled={disabled || quantity >= maxQuantity} onClick={() => onChange(quantity + 1)}><Icon name="plus" size={18} /></button>
  </div>;
}

async function getCart(signal?: AbortSignal): Promise<Cart> {
  const response = await sessionFetch("/api/v1/cart", { cache: "no-store", signal });
  if (!response.ok) throw new Error("Could not load your cart. Sign in again if your session expired.");
  return response.json() as Promise<Cart>;
}

async function writeQuantity(variant: string, quantity: number, version: number, csrfToken: string, signal?: AbortSignal) {
  const response = await sessionFetch("/api/v1/cart/items/" + variant, {
    method: "PUT", signal,
    headers: {
      "Content-Type": "application/json", "X-CSRF-Token": csrfToken,
      "If-Match": '"' + version + '"', "Idempotency-Key": crypto.randomUUID(),
    },
    body: JSON.stringify({ quantity }),
  });
  if (response.status === 409) return { cart: await getCart(signal), conflict: true };
  if (!response.ok) {
    const problem = await response.json().catch(() => null) as { message?: string } | null;
    throw new Error(problem?.message ?? "Could not update your cart.");
  }
  return { cart: await response.json() as Cart, conflict: false };
}

export function AddToCart({ variant, name, unitMinor, csrfToken }: {
  variant: string;
  name: string;
  unitMinor: number;
  csrfToken: string;
}) {
  const updateCount = useContext(SetCartCount);
  const queue = useContext(ShopCartQueue);
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(signal?: AbortSignal) {
    const cart = await getCart(signal);
    if (signal?.aborted) return;
    const existing = cart.lines.find(line => line.variantId === variant)?.quantity ?? 0;
    if (existing + quantity > maxQuantity) {
      throw new Error(`You already have ${existing} in your cart. The limit is ${maxQuantity} per item.`);
    }
    const result = await writeQuantity(variant, existing + quantity, cart.version, csrfToken, signal);
    if (signal?.aborted) return;
    updateCount(result.cart.lines.length);
    if (result.conflict) throw new Error("Your cart changed. Try adding this item again.");
  }

  async function add() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await (queue ? queue.run(save) : save());
      setQuantity(1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not update your cart.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="variant-actions">
    <div className="shop-offering-price">
      <div className="buy-field"><span>Unit price</span><span className="price">{currency.format(unitMinor / 100)}</span></div>
      <div className="buy-field"><span>Quantity</span><QuantityControl name={name} quantity={quantity} disabled={busy} onChange={setQuantity} /></div>
    </div>
    <button type="button" disabled={busy} aria-busy={busy} onClick={add}>
      <Icon name="bag" size={16} /> Add to cart{quantity > 1 && " · " + currency.format(unitMinor * quantity / 100)}
    </button>
    {error && <ErrorMessage>{error}</ErrorMessage>}
  </div>;
}

export function CartControls({ initialCart, csrfToken }: { initialCart: Cart; csrfToken: string }) {
  const [cart, setCart] = useState(initialCart);
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const updateCount = useContext(SetCartCount);
  const queue = useContext(ShopCartQueue);
  useEffect(() => updateCount(cart.lines.length), [cart.lines.length, updateCount]);
  const [setQuantity] = useState(() => cartQueue(
    initialCart,
    (variant, quantity, version, signal) => writeQuantity(variant, quantity, version, csrfToken, signal),
    getCart,
    (current, pending, error) => {
      setCart(current);
      setSaving(pending);
      setNotice(error ?? "");
    },
  ));

  if (!cart.lines.length) return <div className="empty-state">
    <span className="tile-icon"><Icon name="bag" /></span><h2>Your cart is empty</h2>
    <p>Find something sweet in the dessert menu.</p><Link className="button" href="/shop">Browse desserts</Link>
    {notice && <ErrorMessage>{notice}</ErrorMessage>}
  </div>;

  return (
    <div className="cart-layout">
      <div className="cart-items">
      <ul className="item-list" aria-label="Cart items">
        {cart.lines.map((line) => (
          <li className="cart-item" key={line.variantId}>
            <CartPhoto key={line.imageRef ?? line.variantId} imageRef={line.imageRef} name={line.product} />
            <div className="cart-item-details">
              <div>
                <h2>{line.product}</h2>
                {distinctProductDetails(line.product, line.variant) && <p className="cart-item-variant">{line.variant}</p>}
                <p className="cart-unit-price"><span>Unit price</span> {currency.format(line.unitMinor / 100)}</p>
                {!line.available && <p className="cart-unavailable">This selection is no longer available.</p>}
              </div>
              <div className="cart-item-actions">
                <div className="buy-field"><span>Quantity</span><QuantityControl name={line.product} quantity={line.quantity} disabled={!line.available}
                  onChange={quantity => void setQuantity(line.variantId, quantity, queue?.signal)} /></div>
                <button className="button-quiet cart-remove" type="button" aria-label={`Remove ${line.product}`} onClick={() => void setQuantity(line.variantId, 0, queue?.signal)}>
                  <Icon name="trash" size={20} />
                </button>
              </div>
            </div>
            <div className="cart-line-total"><span>Item total</span><strong>{currency.format(line.unitMinor * line.quantity / 100)}</strong></div>
          </li>
        ))}
      </ul>
      {notice && <ErrorMessage>{notice}</ErrorMessage>}
      </div>
      <CartSummary cart={cart} saving={saving} failed={!!notice} />
    </div>
  );
}

function CartPhoto({ imageRef, name }: { imageRef?: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  return <div className="cart-photo">
    {imageRef && !failed ? <img src={`/api/v1/catalog/media/${imageRef}`} alt={name} width={160} height={160} loading="lazy" onError={() => setFailed(true)} /> : <span role="img" aria-label={`No photo for ${name}`}><Icon name="cake" size={36} /></span>}
  </div>;
}

function CartSummary({ cart, saving, failed }: { cart: Cart; saving: boolean; failed: boolean }) {
  const checkout = useRef<HTMLAnchorElement>(null);
  const checkoutRequested = useRef(false);
  useEffect(() => {
    if (saving || !checkoutRequested.current) return;
    checkoutRequested.current = false;
    if (!failed) checkout.current?.click();
  }, [saving, failed]);

  const dock = useRef<HTMLElement>(null);
  const [height, setHeight] = useState(240);
  useEffect(() => {
    const element = dock.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setHeight(Math.ceil(element.getBoundingClientRect().height)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const itemCount = cart.lines.length;
  const allAvailable = cart.lines.every(line => line.available);
  return <>
    <div className="cart-summary-space" style={{ height: height + 24 }} aria-hidden="true" />
    <aside ref={dock} className="cart-summary-dock" aria-label="Order summary">
      <div className="cart-summary-inner">
        <div className="cart-summary-description"><h2>Order summary <span>{itemCount} {itemCount === 1 ? "item" : "items"}</span></h2><p>Any delivery fee will be confirmed separately.</p></div>
        <div className="cart-summary-total" aria-live="polite" aria-atomic="true"><span>Estimated subtotal</span><strong>{currency.format(cart.referenceSubtotalMinor / 100)}</strong></div>
        {allAvailable ? <Link ref={checkout} className="button" href="/checkout" prefetch={false}
          onNavigate={event => {
            if (!saving) return;
            event.preventDefault();
            checkoutRequested.current = true;
          }}>Review checkout <Icon name="arrow" size={18} /></Link>
          : <button type="button" disabled>Remove unavailable items</button>}
      </div>
    </aside>
  </>;
}
