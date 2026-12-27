import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { components } from "../../contracts/customer-auth-v1";
import { loginUrl, recoveryUrl, sessionEnded, type CustomerDestination } from "../../session-recovery";
import { readSessionProbe, type BackendRead } from "./backend-client";
import { ApiProblem } from "./problem";
import { sessionCookieName } from "./request";

// Share a single profile check between the home page and its header per render.
export const storefrontSession = cache(async () => {
  if ((await cookies()).get(sessionCookieName)?.value) {
    try {
      const profile = await readSessionProbe<components["schemas"]["CustomerProfile"]>("auth/customer/profile");
      return { profile, ended: false };
    } catch (error) {
      if (!(error instanceof ApiProblem)) throw error;
      return { profile: null, ended: sessionEnded(error.status, error.code) };
    }
  }
  return { profile: null, ended: false };
});

export async function requirePageSession(role: "CUSTOMER" | "ADMIN", destination?: CustomerDestination) {
  const login = loginUrl(role === "ADMIN", destination);
  if (!(await cookies()).get(sessionCookieName)?.value) redirect(login);
  try {
    const session = await readSessionProbe<BackendRead<"getSession">>("session");
    if (session.role === role) return session;
  } catch (error) {
    if (!(error instanceof ApiProblem)) throw error;
    if (sessionEnded(error.status, error.code)) redirect(recoveryUrl(role === "ADMIN", destination));
    if (error.status !== 403) throw error;
  }
  redirect(login);
}
