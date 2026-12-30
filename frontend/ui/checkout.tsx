"use client";

import { useLoadingToast } from "@/ui/loading-toast";

import { DateInput } from "@/ui/date-input";
import { Select } from "@/ui/select";
import { ErrorMessage } from "./error-message";
import { sessionFetch } from "./session-fetch";
import { CheckoutReview } from "./checkout-review";
import { Icon } from "./icons";
import { ReferralField, useReferral } from "./referral-field";
import { consumeReferral, recoveryValue, restoreSubmission } from "./referral-model";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import type { components, operations } from "../contracts/standard-v1";

type Cart = components["schemas"]["Cart"];
type Review = components["schemas"]["CheckoutReview"];
type Order = components["schemas"]["Order"];
type Outcome = components["schemas"]["CheckoutOutcome"];
type ReviewInput = operations["reviewCheckout"]["requestBody"]["content"]["application/json"];
type Mode = ReviewInput["fulfilment"];

function malaysiaInput(instant: number) {
  return new Date(instant + 8 * 3600000).toISOString().slice(0, 16);
}

const activeReviewKey = "sweetcommerce.activeReview";

async function api<T>(path: string, method: string, csrf: string, key?: string, body?: object): Promise<T> {
  const headers = new Headers();
  if (method !== "GET") headers.set("X-CSRF-Token", csrf);
  if (key) headers.set("Idempotency-Key", key);
  if (body) headers.set("Content-Type", "application/json");
  const response = await sessionFetch("/api/v1/" + path, { method, headers, body: body && JSON.stringify(body), cache: "no-store" });
  if (!response.ok) {
    const issue = await response.json().catch(() => null) as { message?: string } | null;
    throw new Error(issue?.message ?? "The request could not be completed. Try again.");
  }
  return response.json() as Promise<T>;
}

export function Checkout({ cart, csrfToken, accountId }: { cart: Cart; csrfToken: string; accountId: string }) {
  const router = useRouter();
  const referral = useReferral(accountId);
  const [mode, setMode] = useState<Mode>("PICKUP");
  const [pending, setPending] = useState<{ review: Review; input: ReviewInput; key: string; salesperson?: string }>();
  const [restored, setRestored] = useState<ReturnType<typeof restoreSubmission>>();
  const recoverId = restored?.key;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [handoff, setHandoff] = useState("");
  const [expired, setExpired] = useState(false);
  const expiresAt = pending?.review.expiresAt;
  const progress = useRef<HTMLOListElement>(null);
  const reviewing = Boolean(pending || recoverId);
  const previous = useRef(reviewing);
  useEffect(() => {
    if (previous.current === reviewing) return;
    previous.current = reviewing;
    progress.current?.focus({ preventScroll: true });
    progress.current?.scrollIntoView({ block: "start" });
  }, [reviewing]);

  useEffect(() => {
    if (!expiresAt) return;
    const timer = window.setTimeout(() => setExpired(true), Math.max(0, Date.parse(expiresAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [expiresAt]);

  useLoadingToast(busy, "Updating checkout…");

  useEffect(() => {
    try { setRestored(restoreSubmission(sessionStorage.getItem(activeReviewKey), accountId)); }
    catch { /* Storage may be disabled. */ }
  }, [accountId]);

  function clearReview() {
    try { sessionStorage.removeItem(activeReviewKey); }
    catch { /* A completed review is still final. */ }
    setRestored(undefined);
    setExpired(false);
    setPending(undefined);
  }

  async function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const data = new FormData(event.currentTarget);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    try {
      const time = new Date(text("handoff") + "+08:00");
      if (!Number.isFinite(time.getTime())) throw new Error("Choose a valid handoff time in Malaysia time.");
      const input: ReviewInput = {
        ...referral.input(),
        fulfilment: mode, requestedHandoffAt: time.toISOString(), cartVersion: cart.version,
        contactName: text("name"), phone: text("phone"),
        items: cart.lines.map((line) => ({ variantId: line.variantId, quantity: line.quantity })),
      };
      if (text("email")) input.notificationEmail = text("email");
      if (mode !== "PICKUP") {
        input.address = { line1: text("address"), city: text("city"), postcode: text("postcode"), region: text("region") };
        if (text("note")) input.address.note = text("note");
      }
      const result = await api<Review>("checkout/review", "POST", csrfToken, crypto.randomUUID(), input);
      setPending({ review: result, input, key: crypto.randomUUID(), salesperson: referral.selected?.displayName });
      try { sessionStorage.setItem(activeReviewKey, recoveryValue(result.reviewId, input.referralCode, accountId)); }
      catch { /* The current page can still resolve the review. */ }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not review the order.");
    } finally {
      setBusy(false);
    }
  }

  async function finish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending || busy || !pending.review.eligible || expired) return;
    const method = new FormData(event.currentTarget).get("payment");
    if (method !== "CASH" && method !== "DUITNOW") return;
    setBusy(true);
    setError("");
    try {
      const { input, review: current, key } = pending;
      const selection = referral.input();
      if (selection.referralCode !== input.referralCode) throw new Error("Your referral changed. Replace this review.");
      const result = await api<Order>("orders", "POST", csrfToken, key, {
        ...input, termsVersion: current.termsVersion, reviewId: current.reviewId, paymentMethod: method,
      });
      consumeReferral(accountId, input.referralCode);
      clearReview();
      router.replace("/orders/" + result.id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Check the review outcome before trying again.");
    } finally {
      setBusy(false);
    }
  }

  async function resolve(time?: string) {
    const id = recoverId ?? pending?.review.reviewId;
    if (!id) return;
    setBusy(true);
    setError("");
    try {
      const outcome = await api<Outcome>("checkout/reviews/" + id + "/abandon", "POST", csrfToken, crypto.randomUUID());
      clearReview();
      if (outcome.orderId) {
        consumeReferral(accountId, restored?.code ?? pending?.input.referralCode);
        router.replace("/orders/" + outcome.orderId);
      } else {
        if (time) setHandoff(malaysiaInput(Date.parse(time)));
        referral.reload();
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not check the earlier review.");
    } finally {
      setBusy(false);
    }
  }

  const data = pending?.review;
  if (!data && !recoverId && (!cart.lines.length || cart.lines.some((line) => !line.available))) {
    return <p>Return to the cart and select available desserts before checking out.</p>;
  }

  return (
    <>
      <ol ref={progress} tabIndex={-1} className="checkout-steps" aria-label="Checkout progress" data-review={reviewing}>
        <li aria-current={!reviewing ? "step" : undefined}>
          {reviewing && data
            ? <button type="button" disabled={busy} onClick={() => void resolve()}><span><Icon name="check" size={18} /></span>Order details</button>
            : <div><span>1</span>Order details</div>}
        </li>
        <li aria-current={reviewing ? "step" : undefined}><div><span>2</span>Review &amp; submit</div></li>
      </ol>
      {recoverId && !data && (
        <div className="surface checkout-panel">
          <h2>Check your previous order</h2>
          <p>Check whether your last order went through before starting another one.</p>
          <button disabled={busy} type="button" onClick={() => void resolve()}>Resolve earlier checkout</button>
        </div>
      )}
      <form className="checkout-grid" onSubmit={review} hidden={reviewing}>
        <section className="surface checkout-panel">
          <h2><Icon name="calendar" /> Pickup or delivery</h2>
          <div className="checkout-field">
            <label htmlFor="fulfilment">How would you like to receive your order?</label>
            <Select id="fulfilment" value={mode} onChange={(event) => setMode(event.target.value as Mode)}>
              <option value="PICKUP">Self pickup</option>
              <option value="MERCHANT_LALAMOVE">Merchant arranges Lalamove</option>
              <option value="CUSTOMER_LALAMOVE">I arrange and pay Lalamove directly</option>
            </Select>
          </div>
          <div className="checkout-field">
            <label htmlFor="handoff">{mode === "PICKUP" ? "Pickup" : "Delivery handoff"} date and time (MYT)</label>
            <DateInput id="handoff" name="handoff" type="datetime-local" required value={handoff}
              onChange={event => setHandoff(event.target.value)} min={malaysiaInput(Date.now()).slice(0, 10) + "T00:00"} />
            <small>We’ll check availability when you review your order.</small>
          </div>
          {mode !== "PICKUP" && <>
            <label>Delivery address<input name="address" autoComplete="street-address" required maxLength={200} /></label>
            <div className="checkout-location">
              <label>City<input name="city" autoComplete="address-level2" required maxLength={100} /></label>
              <label>Postcode<input name="postcode" autoComplete="postal-code" required maxLength={20} /></label>
            </div>
            <label>State or region<input name="region" autoComplete="address-level1" required maxLength={100} /></label>
            <label>Delivery note (optional)<input name="note" maxLength={300} /></label>
          </>}
        </section>
        <section className="surface checkout-panel">
          <h2><Icon name="user" /> Contact details</h2>
          <label>Contact name<input id="contact-name" name="name" autoComplete="name" required maxLength={120} /></label>
          <label>Contact phone<input id="contact-phone" name="phone" autoComplete="tel" type="tel" required maxLength={24} /></label>
          <label>Notification email (optional)<input id="notice-email" name="email" autoComplete="email" type="email" maxLength={254} /></label>
          <ReferralField referral={referral} disabled={busy} />
          <button disabled={busy || referral.checking} type="submit">{busy ? "Checking availability…" : "Review checkout"} <Icon name="arrow" size={18} /></button>
        </section>
      </form>
      {pending && <CheckoutReview data={pending.review} busy={busy} expired={expired}
        referral={pending.salesperson ? pending.salesperson + " · " + pending.input.referralCode : pending.input.referralCode}
        onEdit={resolve} onSubmit={finish} />}
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </>
  );
}
