"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ErrorMessage } from "./error-message";

export function SessionEndedNotice({ merchant = false, sales = false }: { merchant?: boolean; sales?: boolean }) {
  const router = useRouter();
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("session") !== "ended") return;
    setEnded(true);
    url.searchParams.delete("session");
    window.history.replaceState(null, "", url);
    // Discard the previous account's cached layout after in-app navigation.
    router.refresh();
  }, [router]);

  if (!ended) return null;
  if (sales) return <ErrorMessage>Your sales session ended. Log in again or contact the merchant.</ErrorMessage>;
  return <ErrorMessage>{merchant
    ? "Your merchant session ended. Log in again or contact your store administrator."
    : "Your session ended. Log in again or sign up for a new account."}</ErrorMessage>;
}
