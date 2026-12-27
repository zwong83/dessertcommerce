"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ErrorMessage } from "./error-message";
import { useLoadingToast } from "./loading-toast";
import { prepareMutation, sendStandard, StandardProblem } from "./standard-api";
import { Icon } from "./icons";

const storageKey = "sweetcommerce.sales.invitation";

function readInvitation() {
  // The secret stays in the tab during login. Never put it in a request URL.
  const hash = window.location.hash;
  let token = new URLSearchParams(hash.slice(1)).get("token") ?? "";
  try {
    if (hash) {
      sessionStorage.removeItem(storageKey);
      if (/^[A-Za-z0-9_-]{43}$/.test(token)) sessionStorage.setItem(storageKey, token);
      window.history.replaceState(window.history.state, "", window.location.pathname);
    } else {
      token = sessionStorage.getItem(storageKey) ?? "";
    }
  } catch {
    // When storage is blocked the user can reopen the original link after login.
  }
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : "";
}

export function SalesInvitation({ csrfToken, name, merchant = false }: { csrfToken?: string; name: string; merchant?: boolean }) {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useLoadingToast(busy || token === null, busy ? "Joining the sales team…" : "Checking your invitation…");
  useEffect(() => {
    const read = () => setToken(readInvitation());
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  async function accept() {
    if (!token || !csrfToken || busy) return;
    setBusy(true);
    setError("");
    try {
      await sendStandard(prepareMutation({ path: "commissions/join", json: { token } }), csrfToken);
      try { sessionStorage.removeItem(storageKey); } catch { /* Storage unavailable. */ }
      router.replace("/sales");
      router.refresh();
    } catch (failure) {
      setError(failure instanceof StandardProblem ? failure.message : "Unable to accept the invitation. Please try again.");
      setBusy(false);
    }
  }

  if (token === null) return <div className="sales-invite-state"><span className="tile-icon"><Icon name="lock" size={24} /></span>
    <h2>Getting things ready</h2><p>Checking your invitation…</p></div>;
  if (!token) return <div className="sales-invite-state">
    <span className="tile-icon"><Icon name="inbox" size={24} /></span>
    <p className="eyebrow">One more thing</p><h2>You’ll need your invitation link</h2>
    <p>Open the full private link your merchant shared with you to join the team.</p>
    <div className="sales-invite-note"><Icon name="lock" size={18} /><p>Can’t find it? Ask your merchant for a new setup link.</p></div>
    <a className="button button-secondary" href="/shop">Back to the shop<Icon name="arrow" size={18} /></a>
  </div>;
  if (merchant) return <div className="sales-invite-state">
    <span className="tile-icon"><Icon name="user" size={24} /></span>
    <p className="eyebrow">Personal account required</p><h2>Join with your own account</h2>
    <p>You’re currently signed in as the merchant. Open this invitation in a private browser window and log in with your personal customer account.</p>
    <a className="button button-secondary" href="/merchant/commissions?view=team">Back to your sales team<Icon name="arrow" size={18} /></a>
  </div>;
  return <>
    <ol className="sales-invite-steps" aria-label="Joining the team">
      <li data-complete={Boolean(csrfToken)} aria-current={!csrfToken ? "step" : undefined}>
        <span>{csrfToken ? <Icon name="check" size={16} /> : "1"}</span>Personal account
      </li>
      <li aria-current={csrfToken ? "step" : undefined}><span>2</span>Accept invitation</li>
    </ol>
    <div className="sales-invite-state">
      <span className="tile-icon"><Icon name={csrfToken ? "check" : "user"} size={24} /></span>
      <h2>{csrfToken ? "You’re one step away" : "Let’s get you started"}</h2>
      <p>{csrfToken ? "Confirm your account below to connect it to your sales membership."
        : "Log in or create a personal account to accept your invitation."}</p>
      {csrfToken ? <div className="sales-invite-account"><span><Icon name="user" size={21} /></span>
        <div><small>Joining as</small><strong>{name}</strong></div>
      </div> : null}
      {csrfToken
        ? <button type="button" className="sales-invite-primary" disabled={busy} onClick={accept}>
          {busy ? "Joining the team…" : "Accept invitation"}<Icon name="arrow" size={18} /></button>
        : <a className="button sales-invite-primary" href="/login?next=/sales/join">Log in or sign up<Icon name="arrow" size={18} /></a>}
      <p className="sales-invite-helper">{csrfToken ? "Only continue if this is your personal account."
        : "Already have a customer account? Use the same login."}</p>
    </div>
    <div className="sales-invite-note"><Icon name="lock" size={18} /><p>{csrfToken
      ? "Your sales and commission statements will be available in your personal dashboard."
      : "Your invitation stays in this tab while you log in. If needed, reopen the original link after signing in."}</p></div>
    {error && <ErrorMessage>{error}</ErrorMessage>}
  </>;
}
