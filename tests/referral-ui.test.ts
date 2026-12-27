import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import CustomerSignIn from "../frontend/app/(storefront)/login/page";
import { ReferralField, type useReferral } from "../frontend/ui/referral-field";

test("U5 · Login can return to sales and setup without accepting arbitrary destinations", async () => {
  async function destination(next: string) {
    const page = await CustomerSignIn({ searchParams: Promise.resolve({ next }) });
    return page.props.children.props.destination;
  }
  for (const path of ["/sales", "/sales/join", "/profile", "/events", "/events/new"]) {
    assert.equal(await destination(path), path);
  }
  for (const path of ["//elsewhere.test", "/sales/join?token=secret", "/merchant/commissions"]) {
    assert.equal(await destination(path), "/shop");
  }
});

const mei = { displayName: "Mei Tan", code: "MEI26" };
const arif = { displayName: "Arif Lim", code: "ARIF26" };

function field(state: Partial<ReturnType<typeof useReferral>>) {
  const noop = () => {};
  return renderToStaticMarkup(createElement(ReferralField, { referral: {
    options: [], checking: false, selected: undefined, draft: "", error: "",
    choose: noop, apply: noop, input: () => ({}), reload: noop, retry: noop, edit: noop, ...state,
  } }));
}

test("U2 · A failed replacement offers an explicit way to keep the existing referral", () => {
  const html = field({ options: [{ code: mei.code, person: mei }], selected: mei, draft: "RETIRED", error: "Code unavailable" });
  assert.match(html, /Keep Mei Tan/);
  assert.match(html, /Remove referral/);
  assert.match(html, /aria-describedby="referral-help referral-error"/);
  assert.match(html, /id="referral-error" role="alert">Code unavailable/);
});

test("U2 · Conflicting links show both public names and codes without preselecting either", () => {
  const html = field({ options: [mei, arif].map(person => ({ code: person.code, person })) });
  assert.match(html, /Keep Mei Tan · MEI26/);
  assert.match(html, /Use Arif Lim · ARIF26/);
  assert.match(html, /Continue without referral/);
  assert.doesNotMatch(html, /Referred by/);
});
