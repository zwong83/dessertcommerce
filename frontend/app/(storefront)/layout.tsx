import type { ReactNode } from "react";
import { storefrontSession } from "@/server/http/page-session";
import { SiteShell } from "@/ui/site-shell";

export default async function StorefrontLayout({ children }: { children: ReactNode }) {
  const { profile, cartSession } = await storefrontSession();
  return <SiteShell displayName={profile?.displayName} cartSession={cartSession}>{children}</SiteShell>;
}
