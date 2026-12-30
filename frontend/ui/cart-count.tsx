"use client";

import { createContext, useCallback, useRef, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { components } from "../contracts/standard-v1";
import { shopCartQueue } from "./cart-quantity";
import { watchSessionChange } from "./session-navigation";
import { recoveryUrl, customerDestination } from "../session-recovery";

export type CartSession = Pick<components["schemas"]["Session"], "accountId" | "expiresAt">;

export const SetCartCount = createContext<(count: number) => void>(() => {});
export const CartCount = createContext(0);
export const ShopCartQueue = createContext<ReturnType<typeof shopCartQueue> | null>(null);

export function CartCountProvider({ children, session }: { children: ReactNode; session: CartSession }) {
  const path = usePathname();
  const [count, setCount] = useState(0);
  const [queue] = useState(shopCartQueue);

  const [ended, setEnded] = useState(false);
  const request = useRef<AbortController | null>(null);
  const clear = useCallback(() => {
    request.current?.abort();
    queue.reset();
    setCount(0);
    setEnded(true);
  }, [queue]);

  const recover = useCallback(() => {
    clear();
    window.location.replace(recoveryUrl("CUSTOMER", customerDestination(window.location.pathname)));
  }, [clear]);

  useEffect(() => {
    const stopWatching = watchSessionChange(clear);
    const { signal } = queue;
    // Check the actual cookie on resume, including browsers with storage disabled.
    async function verifySession() {
      if (document.hidden) return;
      try {
        const response = await fetch("/api/v1/session", { cache: "no-store", signal });
        if (signal.aborted) return;
        if (response.status === 401 || response.status === 403) return recover();
        if (!response.ok) return;
        const active: components["schemas"]["Session"] = await response.json();
        if (!signal.aborted && (active.role !== "CUSTOMER" || active.accountId !== session.accountId || active.expiresAt !== session.expiresAt)) {
          clear();
          window.location.reload();
        }
      } catch { /* A failed network request does not prove a session ended. */ }
    }
    const expiry = Date.parse(session.expiresAt);
    let timer: number;
    function checkExpiry() {
      const remaining = expiry - Date.now();
      if (remaining <= 0) void verifySession();
      else timer = window.setTimeout(checkExpiry, Math.min(remaining, 2_147_483_647));
    }
    checkExpiry();
    document.addEventListener("visibilitychange", verifySession);
    return () => {
      stopWatching();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", verifySession);
      queue.reset();
    };
  }, [session.accountId, session.expiresAt, clear, recover, queue]);

  const update = useCallback((next: number) => {
    request.current?.abort();
    setCount(next);
  }, []);

  useEffect(() => {
    // CartControls already has the server snapshot, including any local edits.
    if (ended || path === "/cart") return;
    const controller = new AbortController();
    request.current = controller;
    fetch("/api/v1/cart", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (controller.signal.aborted) return;
        if (response.status === 401 || response.status === 403) return recover();
        if (!response.ok) return;
        const cart: components["schemas"]["Cart"] = await response.json();
        if (!controller.signal.aborted) setCount(cart.lines.length);
      })
      .catch(() => { /* Keep the previous count if the badge cannot refresh. */ });
    return () => controller.abort();
  }, [path, ended, recover]);

  if (ended) return null;

  return <SetCartCount.Provider value={update}>
    <ShopCartQueue.Provider value={queue}>
      <CartCount.Provider value={count}>{children}</CartCount.Provider>
    </ShopCartQueue.Provider>
  </SetCartCount.Provider>;
}
