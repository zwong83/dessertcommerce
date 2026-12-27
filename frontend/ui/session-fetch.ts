import { loginUrl, pageRole, sessionEnded } from "../session-recovery";

// Preserve the response body for each form's existing error handling.
export async function sessionFetch(url: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(url, init);
  if (response.status === 401 && typeof window !== "undefined") {
    const problem = await response.clone().json().catch(() => null);
    if (sessionEnded(response.status, problem?.code)) {
      const path = window.location.pathname;
      window.location.replace(loginUrl(pageRole(path), path, true));
    }
  }
  return response;
}
