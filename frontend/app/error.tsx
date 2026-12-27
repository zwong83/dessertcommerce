"use client";

import { RouteFailure } from "@/ui/standard-forms";

export default function PageError({ retry }: { retry: () => void }) {
  return <RouteFailure retry={retry} back={{ href: "/", label: "Back to Gather Dessert" }} />;
}
