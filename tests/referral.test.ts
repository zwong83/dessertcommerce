import assert from "node:assert/strict";
import test from "node:test";
import { lookupReferral, referralStore, recoveryValue, restoreSubmission } from "../frontend/ui/referral-model";

function browser() {
  const values = new Map<string, string>();
  let now = 0;
  const store = referralStore({
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
    removeItem: key => { values.delete(key); },
  }, () => now);
  return { store, values, advance: (ms: number) => { now += ms; } };
}

test("U1 · A link survives login and binds only to the first customer, for seven days from opening", () => {
  const { store, values, advance } = browser();
  store.follow("mei26", null);
  advance(7 * 86_400_000 - 1);
  assert.equal(store.bind("a")?.code, "MEI26");
  advance(1);
  assert.equal(store.bind("a"), null);
  assert.equal(values.size, 0);
  store.follow("MEI26", "a");
  assert.equal(store.bind("b"), null);
  assert.equal(store.bind("a"), null);
  store.follow("MEI26", "b");
  store.clear();
  assert.equal(store.bind("b"), null);
});

test("U2 · A different link preserves the selected referral until the customer chooses", () => {
  const { store } = browser();
  store.follow("MEI26", "a");
  store.follow("mei26", "a");
  assert.equal(store.read()?.alternative, undefined);
  store.follow("arif26", "a");
  assert.equal(store.read()?.code, "MEI26");
  assert.equal(store.read()?.alternative, "ARIF26");
  assert.throws(() => store.follow("bad/link", "a"), /letters or numbers/);
  assert.equal(store.read()?.code, "MEI26");
  store.choose("arif26", "a");
  assert.equal(store.read()?.code, "ARIF26");
  assert.equal(store.read()?.alternative, undefined);
  store.clear();
  assert.equal(store.read(), null);
});

test("U2 · A guest link can be compared on re-login but never discloses a previous account’s selection", () => {
  const { store } = browser();
  store.follow("MEI26", "a");
  store.follow("ARIF26", null);
  assert.equal(store.bind("a")?.alternative, "ARIF26");
  store.follow("ARIF26", null);
  assert.equal(store.bind("b")?.code, "ARIF26");
  assert.equal(store.read()?.alternative, undefined);
});

test("U1/U2 · Only the reviewed code is submitted and success consumes it once", () => {
  const { store } = browser();
  assert.deepEqual(store.input("a", undefined), {});
  store.choose("Mei26", "a");
  assert.deepEqual(store.input("a", "MEI26"), { referralCode: "MEI26" });
  assert.throws(() => store.input("a", undefined), /referral/i);
  assert.throws(() => store.input("b", "MEI26"), /referral/i);
  store.follow("ARIF26", "a");
  assert.throws(() => store.input("a", "MEI26"), /referral/i);
  store.consume("a", "MEI26");
  store.consume("a", "MEI26");
  assert.equal(store.read()?.code, "ARIF26");
  store.consume("a", "ARIF26");
  assert.throws(() => store.input("a", "ARIF26"), /referral/i);
  assert.deepEqual(store.input("a", undefined), {});
});

test("U2 · Malformed stored codes and non-ASCII links cannot become a referral", () => {
  const { store, values } = browser();
  store.choose("MEI26", "a");
  const [key] = values.keys();
  values.set(key, "{");
  assert.equal(store.read(), null);
  assert.throws(() => store.follow("mß26", null), /letters or numbers/);
  assert.throws(() => store.follow("123456789012345678901", null), /letters or numbers/);
  assert.equal(store.read(), null);
});

test("U1/U2 · Link and manual codes resolve through an uncached customer lookup and never accept a substitute", async () => {
  const signal = new AbortController().signal;
  const person = { code: "MEI26", displayName: "Mei Tan" };
  const lookup: typeof fetch = async (path, init) => {
    assert.equal(path, "/api/v1/commissions/referral?code=MEI26");
    assert.equal(init?.cache, "no-store");
    assert.equal(init?.signal, signal);
    return Response.json(person);
  };
  assert.deepEqual(await lookupReferral(" mei26 ", signal, lookup), person);
  await assert.rejects(lookupReferral("ARIF26", signal, async () => Response.json(person)), /check/i);
  await assert.rejects(lookupReferral("MEI26", signal, async () => new Response("", { status: 422 })), /unavailable/i);
});

test("U1 · Recovery remembers the submitted referral and accepts earlier direct-sale keys", () => {
  const key = "64b40724-ea06-40f4-aad7-9e516ddf2778";
  assert.deepEqual(restoreSubmission(recoveryValue(key, "MEI26")), { key, code: "MEI26" });
  assert.equal(recoveryValue(key), key);
  assert.deepEqual(restoreSubmission(key), { key, code: undefined });
  assert.equal(restoreSubmission(null), undefined);
  assert.equal(restoreSubmission("../commands"), undefined);
  const review = recoveryValue(key, "MEI26", "account-a");
  assert.deepEqual(restoreSubmission(review, "account-a"), { key, code: "MEI26" });
  assert.equal(restoreSubmission(review, "account-b"), undefined);
  assert.deepEqual(restoreSubmission(recoveryValue(key, undefined, "account-a"), "account-a"), { key, code: undefined });
});
