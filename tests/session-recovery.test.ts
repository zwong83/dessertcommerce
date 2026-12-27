import assert from "node:assert/strict";
import test from "node:test";
import { loginUrl, recoveryUrl, sessionEnded } from "../frontend/session-recovery";
import { sessionFetch } from "../frontend/ui/session-fetch";

test("session recovery preserves approved destinations and separates merchant login", () => {
  assert.equal(loginUrl(false), "/login");
  assert.equal(recoveryUrl(false, "/sales"), "/session/recover?next=%2Fsales");
  assert.equal(loginUrl(false, "/sales", true), "/login?next=%2Fsales&session=ended");
  assert.equal(loginUrl(true, "/profile", true), "/merchant/login?session=ended");
  assert.equal(loginUrl(false, "//other.example"), "/login");
  assert.equal(loginUrl(false, "/merchant"), "/login");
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
  assert.deepEqual(redirects, ["/login?next=%2Fprofile&session=ended", "/merchant/login?session=ended"]);
});
