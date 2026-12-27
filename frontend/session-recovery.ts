const destinations = ["/shop", "/profile", "/events", "/events/new", "/sales", "/sales/join"] as const;
export type CustomerDestination = typeof destinations[number];

export function customerDestination(value?: string | null) {
  return destinations.find(path => value === path) ?? "/shop";
}

export function loginUrl(merchant: boolean, next?: string | null, ended = false) {
  const query = new URLSearchParams();
  const destination = customerDestination(next);
  if (!merchant && destination !== "/shop") query.set("next", destination);
  if (ended) query.set("session", "ended");
  return (merchant ? "/merchant/login" : "/login") + (query.size ? "?" + query : "");
}

export function recoveryUrl(merchant: boolean, next?: CustomerDestination) {
  const query = new URLSearchParams();
  if (merchant) query.set("merchant", "1");
  else if (next) query.set("next", next);
  return "/session/recover" + (query.size ? "?" + query : "");
}

export function sessionEnded(status: number, code?: string) {
  return status === 401 && code === "UNAUTHENTICATED";
}
