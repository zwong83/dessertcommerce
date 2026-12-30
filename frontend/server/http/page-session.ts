import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { components } from "../../contracts/customer-auth-v1";
import { loginUrl, recoveryUrl, sessionEnded, type CustomerDestination, type SessionRole } from "../../session-recovery";
import { readSessionProbe, type BackendRead } from "./backend-client";
import { ApiProblem } from "./problem";
import { sessionCookieName } from "./request";

// Share one session check per render between the shell and the page guard.
export const pageSession = cache(async () => {
  if (!(await cookies()).get(sessionCookieName)?.value) return { session: null, ended: false };
  try {
    const session = await readSessionProbe<BackendRead<"getSession">>("session");
    return { session, ended: false };
  } catch (error) {
    if (!(error instanceof ApiProblem)) throw error;
    if (sessionEnded(error.status, error.code)) return { session: null, ended: true };
    if (error.status === 403) return { session: null, ended: false };
    throw error;
  }
});

export const storefrontSession = cache(async () => {
  try {
    const { session, ended } = await pageSession();
    if (session?.role !== "CUSTOMER") return { profile: null, ended };
    const profile = await readSessionProbe<components["schemas"]["CustomerProfile"]>("auth/customer/profile");
    return { profile, ended: false, cartSession: { accountId: session.accountId, expiresAt: session.expiresAt } };
  } catch (error) {
    if (!(error instanceof ApiProblem)) throw error;
    return { profile: null, ended: sessionEnded(error.status, error.code) };
  }
});

export async function requirePageSession(role: SessionRole, destination?: CustomerDestination) {
  const { session, ended } = await pageSession();
  if (ended) redirect(recoveryUrl(role, destination));
  if (session?.role !== role) redirect(loginUrl(role, destination));
  return session;
}
