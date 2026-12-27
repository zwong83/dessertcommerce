"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { SalesWorkspace, type SalesProps, type SalesView } from "./sales-workspace";
import { useLoadingToast } from "./loading-toast";

export function CommissionDashboard(props: SalesProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  useLoadingToast(pending, "Updating sales…");
  function navigate(view: SalesView, query = props.query, month = props.initial.month) {
    const params = new URLSearchParams({ view, ...query });
    if (view === "commission") params.set("month", month);
    startTransition(() => router.replace("?" + params, { scroll: false }));
  }
  return <SalesWorkspace {...props} pending={pending} navigate={navigate}
    refresh={() => startTransition(() => router.refresh())} />;
}
