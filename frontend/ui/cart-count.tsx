"use client";

import { createContext, useCallback, useRef, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { components } from "../contracts/standard-v1";

export const SetCartCount = createContext<(count: number) => void>(() => {});
export const CartCount = createContext(0);

export function CartCountProvider({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [count, setCount] = useState(0);

  const request = useRef<AbortController | null>(null);
  const update = useCallback((next: number) => {
    request.current?.abort();
    setCount(next);
  }, []);

  useEffect(() => {
    // CartControls already has the server snapshot, including any local edits.
    if (path === "/cart") return;
    const controller = new AbortController();
    request.current = controller;
    fetch("/api/v1/cart", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) return;
        const cart: components["schemas"]["Cart"] = await response.json();
        if (!controller.signal.aborted) setCount(cart.lines.length);
      })
      .catch(() => { /* Keep the previous count if the badge cannot refresh. */ });
    return () => controller.abort();
  }, [path]);

  return <SetCartCount.Provider value={update}>
    <CartCount.Provider value={count}>{children}</CartCount.Provider>
  </SetCartCount.Provider>;
}
