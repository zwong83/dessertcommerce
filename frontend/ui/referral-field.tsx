"use client";

import { useEffect, useRef, useState } from "react";
import { lookupReferral, referralCode, referralKey, referrals, type Referral } from "./referral-model";

type Option = { code: string; person?: Referral; error?: string };

async function resolve(code: string, signal: AbortSignal): Promise<Option> {
  try {
    return { code, person: await lookupReferral(code, signal) };
  } catch (failure) {
    const error = failure instanceof Error && !(failure instanceof TypeError)
      ? failure.message : "We couldn’t check your referral. Please try again.";
    return { code, error };
  }
}

export function useReferral(accountId: string) {
  const [options, setOptions] = useState<Option[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(true);
  const controller = useRef<AbortController | null>(null);
  const inMemory = useRef(false);
  const selected = options.length === 1 ? options[0].person : undefined;

  function choose(person?: Referral) {
    controller.current?.abort();
    try {
      if (person) referrals.choose(person.code, accountId);
      else referrals.clear();
      inMemory.current = false;
    } catch {
      inMemory.current = true;
    }
    setDraft("");
    setError("");
    setOptions(person ? [{ code: person.code, person }] : []);
    setChecking(false);
  }

  async function check(codes: string[], manual = false) {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setChecking(true);
    setError("");
    const results = await Promise.all(codes.map(code => resolve(code, request.signal)));
    if (request.signal.aborted) return;
    setChecking(false);
    if (!manual) {
      setOptions(results);
      return;
    }
    const candidate = results[0];
    if (!candidate.person) {
      setError(candidate.error ?? "Try another code.");
      return;
    }
    setDraft("");
    const original = options[0];
    if (original?.person && original.code !== candidate.code) setOptions([original, candidate]);
    else choose(candidate.person);
  }

  function apply() {
    try { void check([referralCode(draft)], true); }
    catch (failure) { if (failure instanceof Error) setError(failure.message); }
  }

  function reload() {
    try {
      const saved = referrals.bind(accountId);
      void check(saved ? [saved.code, ...(saved.alternative ? [saved.alternative] : [])] : []);
    } catch {
      inMemory.current = true;
      setChecking(false);
    }
  }

  useEffect(() => {
    reload();
    function changed(event: StorageEvent) {
      if (event.key !== referralKey && event.key !== null) return;
      controller.current?.abort();
      setChecking(false);
      setOptions([]);
      setError("Your referral changed in another tab. Check again before continuing.");
    }
    window.addEventListener("storage", changed);
    return () => {
      window.removeEventListener("storage", changed);
      controller.current?.abort();
    };
  }, [accountId]);

  function input() {
    if (checking) throw new Error("Please wait while we check the referral.");
    if (draft.trim() || error || (options.length && !selected)) {
      throw new Error("Apply the code, choose a salesperson or continue without a referral.");
    }
    if (inMemory.current) return selected ? { referralCode: selected.code } : {};
    try { return referrals.input(accountId, selected?.code); }
    catch (failure) {
      reload();
      throw failure;
    }
  }

  return { options, selected, checking, draft, error, choose, apply, input, reload,
    edit(value: string) { setDraft(value); setError(""); },
    retry() { void check(options.map(option => option.code)); },
  };
}

export function ReferralField({ referral, disabled }: { referral: ReturnType<typeof useReferral>; disabled?: boolean }) {
  const { options, selected, checking, draft, error, choose, apply } = referral;
  const conflict = options.length > 1;
  return <div className="form-stack" role="group" aria-label="Sales referral" style={{ minWidth: 0, overflowWrap: "anywhere" }}>
    <div role="status">
      {checking ? "Checking referral…" : selected
        ? <strong>Referred by {selected.displayName} · {selected.code}</strong>
        : conflict ? <strong>Which salesperson should receive credit?</strong> : null}
    </div>
    {conflict && !checking && <div className="actions">{options.map(({ code, person }, index) => person &&
      <button type="button" key={code} className="button-secondary" disabled={disabled} onClick={() => choose(person)}>
        {index ? "Use" : "Keep"} {person.displayName} · {code}
      </button>)}</div>}
    {!checking && options.map(option => option.error && <div role="alert" key={option.code}>{option.error}</div>)}
    {!conflict && <>
      <label htmlFor="referral-code">{selected ? "Use a different code" : "Referral code (optional)"}</label>
      <div className="actions">
        <input id="referral-code" value={draft} onChange={event => referral.edit(event.target.value)}
          autoComplete="off" spellCheck={false} autoCapitalize="characters" disabled={disabled || checking}
          style={{ minWidth: 0, flex: "1 1 10rem" }}
          aria-describedby={error ? "referral-help referral-error" : "referral-help"} aria-invalid={!!error}
          onKeyDown={event => {
            if (event.key === "Enter") { event.preventDefault(); apply(); }
          }} />
        <button type="button" className="button-secondary" disabled={disabled || checking || !draft.trim()} onClick={apply}>Apply code</button>
      </div>
    </>}
    {error && <div id="referral-error" role="alert">{error}</div>}
    <small id="referral-help">A referral gives your salesperson credit for this purchase. Your price stays the same.</small>
    <div className="actions">
      {selected && draft && <button type="button" className="button-secondary" disabled={disabled || checking}
        onClick={() => referral.edit("")}>Keep {selected.displayName}</button>}
      {options.some(option => option.error) && <button type="button" className="button-quiet" disabled={disabled || checking} onClick={referral.retry}>Try again</button>}
      {error && !draft && <button type="button" className="button-quiet" disabled={disabled || checking} onClick={referral.reload}>Check again</button>}
      {(options.length > 0 || error || draft || checking) && <button type="button" className="button-quiet" disabled={disabled} onClick={() => choose()}>
        {selected ? "Remove referral" : "Continue without referral"}
      </button>}
    </div>
  </div>;
}
