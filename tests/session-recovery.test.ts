import assert from "node:assert/strict";
import test from "node:test";
import { GET as recover } from "../frontend/app/session/recover/route";
import { loginUrl, recoveryUrl, sessionEnded } from "../frontend/session-recovery";
import { sessionFetch } from "../frontend/ui/session-fetch";
import { replaceSession, watchSessionChange } from "../frontend/ui/session-navigation";

test("logout clears the initiating tab once and only tells peer tabs to reload", { timeout: 3000 }, async t => {
  const actions: string[] = [];
  const location = { reload: () => actions.push("reload"), replace: (to: string) => actions.push(to) };
  const tab = Object.assign(new EventTarget(), { location });
  Object.defineProperty(globalThis, "window", { value: tab, configurable: true });
  const stop = watchSessionChange(() => actions.push("clear"));
  const peer = new BroadcastChannel("sweetcommerce.sessionChanged");
  t.after(() => {
    stop();
    peer.close();
    Reflect.deleteProperty(globalThis, "window");
  });
  const received = new Promise<unknown>(resolve => { peer.onmessage = event => resolve(event.data); });
  replaceSession("/login");
  assert.equal(await received, "changed");
  assert.deepEqual(actions, ["clear", "/login"]);
});

test("session recovery preserves approved customer destinations and separates staff login", () => {
  assert.equal(loginUrl("CUSTOMER"), "/login");
  assert.equal(recoveryUrl("CUSTOMER", "/profile"), "/session/recover?next=%2Fprofile");
  assert.equal(loginUrl("CUSTOMER", "/profile", true), "/login?next=%2Fprofile&session=ended");
  assert.equal(loginUrl("ADMIN", "/profile", true), "/merchant/login?session=ended");
  assert.equal(loginUrl("SALESPERSON", "/profile", true), "/sales/login?session=ended");
  assert.equal(loginUrl("CUSTOMER", "//other.example"), "/login");
  assert.equal(loginUrl("CUSTOMER", "/merchant"), "/login");
  assert.equal(loginUrl("CUSTOMER", "/sales"), "/login");
});

test("the recovery endpoint returns guests to the correct portal without a session-ended notice", async () => {
  for (const [role, expected] of [["ADMIN", "/merchant/login"], ["CUSTOMER", "/login"], ["SALESPERSON", "/sales/login"]] as const) {
    const response = await recover(new Request(new URL(recoveryUrl(role), "https://example.test")));
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("Location"), expected);
    assert.equal(response.headers.get("Set-Cookie"), null);
  }
});

test("invalid credentials, forbidden access and service errors do not expire sessions", () => {
  assert.equal(sessionEnded(401, "UNAUTHENTICATED"), true);
  assert.equal(sessionEnded(401, "CREDENTIALS_INVALID"), false);
  assert.equal(sessionEnded(403, "FORBIDDEN"), false);
  assert.equal(sessionEnded(503, "DEPENDENCY_UNAVAILABLE"), false);
});

test("protected form requests redirect only on session loss and preserve response bodies", async t => {
  const redirects: string[] = [];
  const location = { pathname: "/profile", replace: (to: string) => redirects.push(to) };
  Object.defineProperty(globalThis, "window", { value: { location }, configurable: true });
  t.after(() => { Reflect.deleteProperty(globalThis, "window"); });
  const request = t.mock.method(globalThis, "fetch", async () => Response.json({ code: "CREDENTIALS_INVALID" }, { status: 401 }));
  await sessionFetch("/api/v1/auth/customer/account");
  assert.deepEqual(redirects, []);
  request.mock.mockImplementation(async () => Response.json({ code: "UNAUTHENTICATED" }, { status: 401 }));
  const response = await sessionFetch("/api/v1/auth/customer/account");
  assert.deepEqual(await response.json(), { code: "UNAUTHENTICATED" });
  location.pathname = "/merchant/catalog";
  await sessionFetch("/api/v1/admin/products");
  location.pathname = "/sales";
  await sessionFetch("/api/v1/commissions");
  location.pathname = "/sales/profile";
  await sessionFetch("/api/v1/auth/sales/account/password");
  assert.deepEqual(redirects, ["/login?next=%2Fprofile&session=ended", "/merchant/login?session=ended",
    "/sales/login?session=ended", "/sales/login?session=ended"]);
});
