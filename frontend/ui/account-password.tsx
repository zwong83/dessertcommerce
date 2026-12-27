"use client";

import { type FormEvent, useState } from "react";
import { authRequest } from "./auth-api";
import { meetsPasswordRules, PasswordChecklist } from "./customer-password-policy";
import { ErrorMessage } from "./error-message";
import { useLoadingToast } from "./loading-toast";
import { PasswordField } from "./password-field";

export function ChangePassword({ csrfToken, account }: { csrfToken: string; account: "customer" | "sales" }) {
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  useLoadingToast(busy, "Saving your changes…");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const canConfirm = meetsPasswordRules(newPassword);

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setSaved(false);
    if (!canConfirm) {
      setError("Meet all five password requirements before continuing.");
      return;
    }
    if (newPassword !== data.get("confirmPassword")) {
      setError("The new passwords do not match.");
      const confirmation = form.elements.namedItem("confirmPassword");
      if (confirmation instanceof HTMLInputElement) confirmation.focus();
      return;
    }
    setBusy(true);
    setError("");
    try {
      await authRequest<void>("auth/" + account + "/account/password", {
        currentPassword: data.get("currentPassword"), newPassword,
      }, { csrfToken });
      form.reset();
      setNewPassword("");
      setSaved(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not change your password.");
    } finally {
      setBusy(false);
    }
  }

  return <form className="form-stack account-form" onSubmit={changePassword} onChange={() => setSaved(false)}>
    <PasswordField id="security-current-password" name="currentPassword" label="Current password"
      autoComplete="current-password" maxLength={128} required disabled={busy} />
    <PasswordField id="security-new-password" name="newPassword" label="New password"
      autoComplete="new-password" maxLength={128} required disabled={busy} value={newPassword}
      onChange={event => setNewPassword(event.target.value)} aria-describedby="security-password-help" />
    <PasswordChecklist id="security-password-help" password={newPassword} />
    <PasswordField id="security-confirm-password" name="confirmPassword" label="Confirm new password"
      autoComplete="new-password" maxLength={128} required disabled={busy || !canConfirm} />
    <button type="submit" disabled={busy}>{busy ? "Changing password…" : "Change password"}</button>
    {saved && <p role="status">Password changed. You’ve been logged out on other devices.</p>}
    {error && <ErrorMessage>{error}</ErrorMessage>}
  </form>;
}
