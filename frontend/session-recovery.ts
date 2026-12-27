import type { components } from "./contracts/standard-v1";

export type SessionRole = components["schemas"]["Session"]["role"];

const signInPages = {
  CUSTOMER: "/login",
  ADMIN: "/merchant/login",
  SALESPERSON: "/sales/login",
} satisfies Record<SessionRole, string>;

const destinations = ["/shop", "/profile", "/events", "/events/new"] as const;
export type CustomerDestination = typeof destinations[number];

export function customerDestination(value?: string | null) {
  return destinations.find(path => value === path) ?? "/shop";
}

export function pageRole(path: string): SessionRole {
  if (path === "/merchant" || path.startsWith("/merchant/")) return "ADMIN";
  if (path === "/sales" || path.startsWith("/sales/")) return "SALESPERSON";
  return "CUSTOMER";
}

export function loginUrl(role: SessionRole, next?: string | null, ended = false) {
  const query = new URLSearchParams();
  const destination = customerDestination(next);
  if (role === "CUSTOMER" && destination !== "/shop") query.set("next", destination);
  if (ended) query.set("session", "ended");
  return signInPages[role] + (query.size ? "?" + query : "");
}

export function recoveryUrl(role: SessionRole, next?: CustomerDestination) {
  const query = new URLSearchParams();
  if (role !== "CUSTOMER") query.set("role", role);
  else if (next) query.set("next", next);
  return "/session/recover" + (query.size ? "?" + query : "");
}

export function sessionEnded(status: number, code?: string) {
  return status === 401 && code === "UNAUTHENTICATED";
}
