"use client";

import { useLoadingToast } from "@/ui/loading-toast";

import { ErrorMessage } from "./error-message";
import { referrals } from "./referral-model";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function Logout({ csrfToken, login, label = "Log out" }: { csrfToken: string; login: string; label?: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "sending" | "failed">("idle");
  useLoadingToast(status === "sending", "Logging out…");

  async function logout() {
    setStatus("sending");
    try {
      const response = await fetch("/api/v1/session/logout", { method: "POST", headers: { "X-CSRF-Token": csrfToken } });
      if (!response.ok && response.status !== 401) throw new Error("Logout failed.");
      try { referrals.clear(); } catch { /* Storage may be disabled. */ }
      try { sessionStorage.removeItem("sweetcommerce.activeReview"); } catch { /* Storage may be disabled. */ }
      router.replace(login);
      router.refresh();
    } catch {
      setStatus("failed");
    }
  }

  return (
    <>
      <button className="button-quiet" type="button" disabled={status === "sending"} onClick={logout}>{status === "sending" ? "Logging out…" : label}</button>
      {status === "failed" && <ErrorMessage>Could not log out. Try again.</ErrorMessage>}
    </>
  );
}
