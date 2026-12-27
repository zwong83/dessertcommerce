"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ErrorMessage } from "./error-message";
import { useLoadingToast } from "./loading-toast";
import { prepareMutation, sendStandard, StandardProblem } from "./standard-api";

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

export function SalesInvitation({ csrfToken, name }: { csrfToken?: string; name: string }) {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useLoadingToast(busy, "Joining the sales team…");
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

  if (token === null) return <p role="status">Checking your invitation…</p>;
  if (!token) return <p>Open the full private link from your merchant to continue.</p>;
  if (!csrfToken) return <>
    <p>Use your personal account to access your referral link and monthly statements. If your browser blocks storage, reopen the invitation after logging in.</p>
    <a className="button" href="/login?next=/sales/join">Log in or sign up</a>
  </>;
  return <>
    <p>Accepting links <strong>{name}</strong> to this sales membership. Only accept if this is your account.</p>
    {error && <ErrorMessage>{error}</ErrorMessage>}
    <button type="button" disabled={busy} onClick={accept}>Accept invitation</button>
  </>;
}
