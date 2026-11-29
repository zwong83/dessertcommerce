"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { createLoadingTracker } from "./loading-tracker";

const LoadingContext = createContext<ReturnType<typeof createLoadingTracker> | null>(null);
const serverSnapshot = () => null;

function LoadingNotice({ message }: { message: string }) {
  return <div className="site-loading-position">
    <div className="site-loading-toast" role="status" aria-live="polite" aria-atomic="true">
      <span className="site-loading-spinner" aria-hidden="true" />
      <span>{message}</span>
    </div>
  </div>;
}

export function LoadingProvider({ children }: { children: ReactNode }) {
  const [tracker] = useState(createLoadingTracker);
  const message = useSyncExternalStore(tracker.subscribe, tracker.getSnapshot, serverSnapshot);
  return <LoadingContext.Provider value={tracker}>
    {children}
    {message && <LoadingNotice message={message} />}
  </LoadingContext.Provider>;
}

/** Tie the toast to the operation's actual lifetime, including unmount and failure. */
export function useLoadingToast(active: boolean, message = "Please wait…") {
  const tracker = useContext(LoadingContext);
  useEffect(() => {
    if (active) return tracker?.begin(message);
  }, [active, message, tracker]);
}

export function LoadingToast({ children = "Loading…" }: { children?: string }) {
  const [mounted, setMounted] = useState(false);
  useLoadingToast(true, children);
  useEffect(() => setMounted(true), []);
  // Streaming route fallbacks also provide feedback before JavaScript hydrates.
  return mounted ? null : <LoadingNotice message={children} />;
}
