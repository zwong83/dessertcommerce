import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { SiteShell } from "../frontend/ui/site-shell";
import { SalesAccessForm } from "../frontend/ui/sales-access-form";

function shell(path: string) {
  return renderToStaticMarkup(createElement(PathnameContext.Provider, { value: path },
    createElement(SiteShell, { customerSignedIn: true, displayName: "Customer", children: null })));
}

test("sales workspace keeps its own navigation even when the storefront layout has a cached customer", () => {
  for (const path of ["/sales", "/sales/profile"]) {
    const html = shell(path);
    assert.match(html, /Sales portal/);
    assert.match(html, /aria-label="Sales navigation"/);
    assert.match(html, /href="\/sales"/);
    assert.match(html, /href="\/sales\/profile"/);
    assert.equal(html.match(/aria-current="page"/g)?.length, 1);
    assert.equal(html.match(/data-active="true"/g)?.length, 1);
    assert.doesNotMatch(html, /href="\/(?:shop|cart|profile|orders|events)"|Hi, Customer/);
  }
});

test("sales invitation and login show branding without signed-in navigation", () => {
  for (const path of ["/sales/login", "/sales/join"]) {
    const html = shell(path);
    assert.match(html, /Sales portal/);
    assert.doesNotMatch(html, /Sales navigation|Hi, Customer|href="\/(?:profile|shop|sales\/profile)"/);
  }
});

test("storefront footer exposes both staff logins without a public signup link", () => {
  const html = shell("/");
  assert.match(html, /href="\/sales\/login">Salesperson sign-in/);
  assert.match(html, /href="\/merchant\/login">Merchant sign-in/);
  assert.doesNotMatch(html, /href="\/sales\/join"/);
});

test("sales sign-in accepts credentials only and registration keeps the invitation out of the markup", () => {
  const login = renderToStaticMarkup(createElement(SalesAccessForm, {}));
  assert.match(login, /Salesperson sign-in/);
  assert.match(login, /name="username"/);
  assert.match(login, /autoComplete="current-password"/i);
  assert.doesNotMatch(login, /Create account|name="phone"|name="confirmPassword"|href="\/login"/);

  const token = "x".repeat(43);
  const setup = renderToStaticMarkup(createElement(SalesAccessForm, { token }));
  assert.ok(!setup.includes(token));
  for (const name of ["name", "username", "phone", "email", "password", "confirmPassword"]) {
    assert.ok(setup.includes('name="' + name + '"'));
  }
  assert.match(setup, /Create account/);
  assert.doesNotMatch(setup, /href="\/login"|name="role"/);
});
