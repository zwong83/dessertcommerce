"use client";

import { RouteFailure } from "@/ui/standard-forms";

export default function EventsError({ retry }: { retry: () => void }) {
  return <RouteFailure retry={retry} back={{ href: "/shop", label: "Back to shop" }} />;
}
