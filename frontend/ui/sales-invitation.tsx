"use client";

import { type ReactNode, useEffect, useState } from "react";
import { Icon } from "./icons";
import { LoadingToast } from "./loading-toast";
import { SalesAccessForm } from "./sales-access-form";

export function SalesInvitation({ children }: { children?: ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    function readInvitation() {
      // There is no login detour. Keep the secret in memory only and remove it from history.
      const { hash, pathname } = window.location;
      if (!hash) {
        setToken(current => current ?? "");
        return;
      }
      const secret = new URLSearchParams(hash.slice(1)).get("token") ?? "";
      window.history.replaceState(null, "", pathname);
      setToken(/^[A-Za-z0-9_-]{43}$/.test(secret) ? secret : "");
    }
    readInvitation();
    window.addEventListener("hashchange", readInvitation);
    return () => window.removeEventListener("hashchange", readInvitation);
  }, []);

  if (children) return children;
  if (token === null) return <LoadingToast>Opening your invitation…</LoadingToast>;
  if (!token) return <div className="sales-invite-state">
    <span className="tile-icon"><Icon name="inbox" size={24} /></span>
    <h1>You’ll need your invitation link</h1>
    <p>Open the full private link your merchant shared with you. If the link has expired, ask for a new one.</p>
    <a className="button button-secondary" href="/sales/login">Salesperson sign-in<Icon name="arrow" size={18} /></a>
  </div>;
  return <SalesAccessForm key={token} token={token} />;
}
