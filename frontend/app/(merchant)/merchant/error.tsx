"use client";

import { RouteFailure } from "@/ui/standard-forms";

export default function MerchantError({ retry }: { retry: () => void }) {
  return <RouteFailure back={{ href: "/merchant", label: "Return to the merchant workspace" }} retry={retry} />;
}
