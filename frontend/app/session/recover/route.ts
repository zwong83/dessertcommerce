import { readSessionProbe, type BackendRead } from "@/server/http/backend-client";
import { ApiProblem } from "@/server/http/problem";
import { requestCookie, sessionCookieName } from "@/server/http/request";
import { loginUrl, sessionEnded } from "@/session-recovery";

// Server Components cannot expire cookies. Recheck here before clearing one,
// since the browser may already have signed in again in another tab.
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const role = query.get("role");
  const portal = role === "ADMIN" || role === "SALESPERSON" ? role : "CUSTOMER";
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  let ended = false;
  if (requestCookie(request, sessionCookieName)) {
    try {
      await readSessionProbe<BackendRead<"getSession">>("session");
    } catch (error) {
      if (!(error instanceof ApiProblem)) throw error;
      if (sessionEnded(error.status, error.code)) {
        ended = true;
        headers.set("Set-Cookie", sessionCookieName + "=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
      }
    }
  }
  headers.set("Location", loginUrl(portal, query.get("next"), ended));
  return new Response(null, { status: 303, headers });
}
