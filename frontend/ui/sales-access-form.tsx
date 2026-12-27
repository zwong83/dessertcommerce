"use client";

import type { CountryCode } from "libphonenumber-js";
import { type FormEvent, useState } from "react";
import { AccountPhone, internationalPhone } from "./account-phone";
import { authPost } from "./auth-api";
import { meetsPasswordRules, PasswordChecklist, usernamePattern } from "./customer-password-policy";
import { ErrorMessage } from "./error-message";
import { Icon } from "./icons";
import { useLoadingToast } from "./loading-toast";
import { PasswordField } from "./password-field";

export function SalesAccessForm({ token }: { token?: string }) {
  const [country, setCountry] = useState<CountryCode>("MY");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const readyToConfirm = meetsPasswordRules(password);
  useLoadingToast(busy, token ? "Creating your salesperson account…" : "Logging in…");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const username = String(data.get("username")).trim();
    const enteredPassword = String(data.get("password"));
    function invalid(field: string, message: string) {
      const input = form.elements.namedItem(field);
      if (input instanceof HTMLInputElement) input.focus();
      setError(message);
    }
    setError("");
    setBusy(true);
    try {
      if (token) {
        const number = internationalPhone(String(data.get("phone")), country);
        if (!number) return invalid("phone", "Check the country code and phone number.");
        if (!meetsPasswordRules(enteredPassword)) return invalid("password", "Meet all five password requirements before continuing.");
        if (enteredPassword !== data.get("confirmPassword")) return invalid("confirmPassword", "Passwords do not match.");
        const email = String(data.get("email")).trim();
        const registration = {
          name: String(data.get("name")).trim(), username, password: enteredPassword, ...(email ? { email } : {}),
        };
        await authPost("auth/sales/setup", { token, phone: number, registration });
      } else {
        await authPost("auth/sales/login", { username, password: enteredPassword });
      }
      // Load a fresh shell with the new session and discard the form from history.
      window.location.replace("/sales");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="customer-access">
    <h1>{token ? "Create your salesperson account" : "Salesperson sign-in"}</h1>
    <p className="auth-hint">{token
      ? "This single-use invitation expires 72 hours after the merchant creates it."
      : "Enter your salesperson username and password."}</p>
    <form className="form-stack" method="post" onSubmit={submit} onChange={() => setError("")}>
      {token && <>
        <label htmlFor="sales-name">Display name</label>
        <input id="sales-name" name="name" autoComplete="nickname" maxLength={120} required />
      </>}
      <label htmlFor="sales-username">Username</label>
      <input id="sales-username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false}
        minLength={3} maxLength={32} pattern={usernamePattern} required />
      {token && <>
        <AccountPhone id="sales-phone" country={country} onCountryChange={setCountry} value={phone} onChange={setPhone} />
        <label htmlFor="sales-email">Email <small>(optional)</small></label>
        <input id="sales-email" name="email" type="email" autoComplete="email" maxLength={254} />
      </>}
      <PasswordField id="sales-password" name="password" label="Password" required maxLength={128}
        autoComplete={token ? "new-password" : "current-password"} aria-describedby={token ? "sales-password-help" : undefined}
        value={token ? password : undefined} onChange={token ? event => setPassword(event.target.value) : undefined} />
      {token && <>
        <PasswordChecklist id="sales-password-help" password={password} />
        <PasswordField id="sales-confirm-password" name="confirmPassword" label="Confirm Password"
          autoComplete="new-password" maxLength={128} required disabled={!readyToConfirm} />
      </>}
      <button type="submit" disabled={busy}>
        {token ? "Create account" : "Log in"}<Icon name="arrow" size={16} />
      </button>
    </form>
    {!token && <div className="sales-invite-note"><Icon name="lock" size={18} />
      <p>New to the team? Ask your merchant for a private invitation to set up your salesperson account.</p>
    </div>}
    {error && <ErrorMessage>{error}</ErrorMessage>}
  </div>;
}
