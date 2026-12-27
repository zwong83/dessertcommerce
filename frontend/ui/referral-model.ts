import type { components } from "../contracts/commissions-v1";
import { uuid } from "./standard-model";
import { sessionFetch } from "./session-fetch";

export type Referral = components["schemas"]["Referral"];
export type SavedReferral = {
  code: string;
  accountId: string | null;
  expiresAt: number;
  alternative?: string;
  guestLink?: string;
};
export const referralKey = "sweetcommerce.referral";
const lifetime = 7 * 86_400_000;

export function referralCode(value: string) {
  const code = value.trim();
  if (!/^[a-zA-Z0-9]{4,20}$/.test(code)) throw new Error("Use 4 to 20 letters or numbers for the referral code.");
  return code.toUpperCase();
}

export async function lookupReferral(value: string, signal: AbortSignal, request = sessionFetch): Promise<Referral> {
  const code = referralCode(value);
  const response = await request("/api/v1/commissions/referral?" + new URLSearchParams({ code }), {
    signal, cache: "no-store", credentials: "same-origin", redirect: "error",
  });
  if (response.status === 422) throw new Error(code + " is unavailable. Try another code or continue without a referral.");
  if (response.status === 401 || response.status === 403) throw new Error("Sign in again to check this referral.");
  const person = response.ok ? await response.json().catch(() => null) as Referral | null : null;
  if (person?.code !== code || typeof person.displayName !== "string" || !person.displayName.trim()) {
    throw new Error("We couldn’t check your referral. Please try again.");
  }
  return { code, displayName: person.displayName };
}

export function referralStore(storage: Pick<Storage, "getItem" | "setItem" | "removeItem">, now = Date.now) {
  function clear() { storage.removeItem(referralKey); }

  function save(choice: SavedReferral) {
    storage.setItem(referralKey, JSON.stringify(choice));
    return choice;
  }

  function read(): SavedReferral | null {
    const raw = storage.getItem(referralKey);
    if (!raw) return null;
    try {
      const value = JSON.parse(raw) as SavedReferral;
      if (typeof value.code === "string" && referralCode(value.code) === value.code
        && [value.alternative, value.guestLink].every(code => code === undefined || referralCode(code) === code)
        && (value.accountId === null || typeof value.accountId === "string")
        && Number.isSafeInteger(value.expiresAt) && value.expiresAt > now() && value.expiresAt <= now() + lifetime) return value;
    } catch {
      // Discard invalid browser data and allow a new selection.
    }
    clear();
    return null;
  }

  function bind(accountId: string) {
    const choice = read();
    if (!choice) return null;
    if (choice.guestLink) {
      if (choice.accountId !== accountId) return choose(choice.guestLink, accountId);
      const { guestLink, ...previous } = choice;
      return save(guestLink === previous.code ? previous : { ...previous, alternative: guestLink });
    }
    if (choice.accountId === accountId) return choice;
    if (choice.accountId === null) return save({ ...choice, accountId });
    clear();
    return null;
  }

  function choose(code: string, accountId: string | null) {
    return save({ code: referralCode(code), accountId, expiresAt: now() + lifetime });
  }

  function follow(raw: string, accountId: string | null) {
    const code = referralCode(raw);
    const previous = accountId ? bind(accountId) : read();
    if (!previous) return choose(code, accountId);
    if (!accountId && previous.accountId) return save({ ...previous, guestLink: code });
    return previous.code === code ? previous : save({ ...previous, alternative: code });
  }

  function input(accountId: string, reviewedCode?: string): { referralCode?: string } {
    const saved = read();
    if (saved?.code !== reviewedCode || saved?.alternative || saved?.guestLink || (saved && saved.accountId !== accountId)) {
      throw new Error("Your referral changed or expired. Check your selection and review again.");
    }
    return reviewedCode ? { referralCode: reviewedCode } : {};
  }

  function consume(accountId: string, code?: string) {
    if (!code) return;
    const saved = read();
    if (saved?.accountId !== accountId || saved.code !== code) return;
    if (saved.alternative) choose(saved.alternative, accountId);
    else clear();
  }

  return { bind, choose, clear, consume, follow, input, read };
}

export const referrals = referralStore({
  getItem: key => window.localStorage.getItem(key),
  setItem: (key, value) => window.localStorage.setItem(key, value),
  removeItem: key => window.localStorage.removeItem(key),
});

export function bindReferral(accountId: string) {
  try { referrals.bind(accountId); }
  catch { /* Signing in works even when browser storage is disabled. */ }
}

// Preserve the original selection when a response is lost and recovery happens after reload.
export function recoveryValue(key: string, code?: string, accountId?: string) {
  if (accountId) return [key, code, accountId].join(":");
  return code ? key + ":" + code : key;
}

export function restoreSubmission(value: string | null, accountId?: string) {
  const [key, code, owner] = (value ?? "").split(":");
  if (owner && owner !== accountId) return;
  if (uuid.test(key)) return { key, code: code || undefined };
}

export function consumeReferral(accountId: string, code?: string) {
  try { referrals.consume(accountId, code); }
  catch { /* A completed submission must never be retried for a storage failure. */ }
}
