"use client";

import { RouteFailure } from "@/ui/standard-forms";

export default function OrdersError({ retry }: { retry: () => void }) {
  return <RouteFailure back={{ href: "/orders", label: "Go to your newest orders" }} retry={retry} />;
}
