"use client";

import { useLoadingToast } from "@/ui/loading-toast";

import { SetCartCount } from "./cart-count";
import { cartQueue } from "./cart-quantity";
import { useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "./icons";
import { ErrorMessage } from "./error-message";
import { sessionFetch } from "./session-fetch";
import { distinctProductDetails } from "./product-label";
import type { components } from "../contracts/standard-v1";

type Cart = components["schemas"]["Cart"];
type CartNotice = { message: string; error?: boolean };
const currency = new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" });

function CartFeedback({ notice }: { notice: CartNotice | null }) {
  if (!notice) return null;
  return notice.error ? <ErrorMessage>{notice.message}</ErrorMessage> : <span role="status">{notice.message}</span>;
}

async function getCart(): Promise<Cart> {
  const response = await sessionFetch("/api/v1/cart", { cache: "no-store" });
  if (!response.ok) throw new Error("Could not load your cart. Sign in again if your session expired.");
  return response.json() as Promise<Cart>;
}

async function writeQuantity(variant: string, quantity: number, version: number, csrfToken: string) {
  const response = await sessionFetch("/api/v1/cart/items/" + variant, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json", "X-CSRF-Token": csrfToken,
      "If-Match": '"' + version + '"', "Idempotency-Key": crypto.randomUUID(),
    },
    body: JSON.stringify({ quantity }),
  });
  if (response.status === 409) return { cart: await getCart(), conflict: true };
  if (!response.ok) {
    const problem = await response.json().catch(() => null) as { message?: string } | null;
    throw new Error(problem?.message ?? "Could not update your cart.");
  }
  return { cart: await response.json() as Cart, conflict: false };
}

export function AddToCart({ variant, csrfToken }: { variant: string; csrfToken: string }) {
  const updateCount = useContext(SetCartCount);
  const [notice, setNotice] = useState<CartNotice | null>(null);
  const [busy, setBusy] = useState(false);
  useLoadingToast(busy, "Updating your cart…");

  async function add() {
    setBusy(true);
    setNotice(null);
    try {
      const cart = await getCart();
      const quantity = (cart.lines.find((line) => line.variantId === variant)?.quantity ?? 0) + 1;
      const result = await writeQuantity(variant, quantity, cart.version, csrfToken);
      updateCount(result.cart.lines.length);
      setNotice({ message: result.conflict ? "Your cart changed. Try adding this item again." : "Added to your cart.", error: result.conflict });
    } catch (error) {
      setNotice({ message: error instanceof Error ? error.message : "Could not update your cart.", error: true });
    } finally {
      setBusy(false);
    }
  }

  return <div className="variant-actions"><button type="button" disabled={busy} onClick={add}><Icon name="bag" size={16} /> {busy ? "Adding…" : "Add to cart"}</button><CartFeedback notice={notice} /></div>;
}

export function CartControls({ initialCart, csrfToken }: { initialCart: Cart; csrfToken: string }) {
  const [cart, setCart] = useState(initialCart);
  const [notice, setNotice] = useState<CartNotice | null>(null);
  const [saving, setSaving] = useState(false);
  const updateCount = useContext(SetCartCount);
  useEffect(() => updateCount(cart.lines.length), [cart.lines.length, updateCount]);
  const [setQuantity] = useState(() => cartQueue(
    initialCart,
    (variant, quantity, version) => writeQuantity(variant, quantity, version, csrfToken),
    getCart,
    (current, pending, error) => {
      setCart(current);
      setSaving(pending);
      setNotice(error ? { message: error, error: true } : null);
    },
  ));

  if (!cart.lines.length) return <div className="empty-state">
    <span className="tile-icon"><Icon name="bag" /></span><h2>Your cart is empty</h2>
    <p>Find something sweet in the dessert menu.</p><Link className="button" href="/shop">Browse desserts</Link>
    <CartFeedback notice={notice} />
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
                <p className="cart-unit-price">{currency.format(line.unitMinor / 100)} <span>each</span></p>
                {!line.available && <p className="cart-unavailable">This selection is no longer available.</p>}
              </div>
              <div className="cart-item-actions">
                <div className="cart-quantity" role="group" aria-label={`Quantity for ${line.product}`}>
                  <button className="button-quiet" type="button" aria-label={`Decrease quantity of ${line.product}`} disabled={!line.available || line.quantity <= 1} onClick={() => void setQuantity(line.variantId, line.quantity - 1)}><Icon name="minus" size={18} /></button>
                  <output aria-label={`Quantity of ${line.product}`}>{line.quantity}</output>
                  <button className="button-quiet" type="button" aria-label={`Increase quantity of ${line.product}`} disabled={!line.available || line.quantity >= 999} onClick={() => void setQuantity(line.variantId, line.quantity + 1)}><Icon name="plus" size={18} /></button>
                </div>
                <button className="button-quiet cart-remove" type="button" aria-label={`Remove ${line.product}`} onClick={() => void setQuantity(line.variantId, 0)}>
                  <Icon name="trash" size={20} />
                </button>
              </div>
            </div>
            <div className="cart-line-total"><span>Item total</span><strong>{currency.format(line.unitMinor * line.quantity / 100)}</strong></div>
          </li>
        ))}
      </ul>
      <CartFeedback notice={notice} />
      </div>
      <CartSummary cart={cart} saving={saving} failed={!!notice?.error} />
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
