import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { operations } from "@/contracts/commissions-v1";
import { prepareMutation, sendStandard, StandardProblem } from "./standard-api";
import { parseRate, type Invite } from "./commission-model";
import { CopyLink } from "./commission-statement";

type Body<K extends keyof operations> = operations[K] extends {
  requestBody: { content: { "application/json": infer T } };
} ? T : never;

type Request =
  | { action: "create"; month: string }
  | { action: "invite"; id: string; json: Body<"refreshSalesInvite"> }
  | { action: "active"; id: string; json: Body<"toggleSalesPerson"> }
  | { action: "rates"; id: string; json: Body<"setCommissionRate"> }
  | { action: "approve"; id: string; json: Body<"approveCommission"> }
  | { action: "pay"; id: string; month: string };

type Confirmation = Request & { title: string; button: string; description: ReactNode };
export type Ask = (request: Confirmation) => void;

export const monthFields = {
  type: "month", name: "month", min: "2000-01", max: "2099-12", required: true,
  pattern: "20[0-9]{2}-(0[1-9]|1[012])", placeholder: "YYYY-MM",
};

export function command(request: Request, form: FormData) {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const base = "admin/commissions/people";
  if (request.action === "create") {
    const rateBps = parseRate(text("rate"));
    if (rateBps === null) throw new Error("Enter a rate from 0 to 100 with up to two decimal places.");
    const json: Body<"createSalesPerson"> = {
      displayName: text("name"), code: text("code").toUpperCase(), month: text("month"), rateBps,
    };
    if (!json.displayName) throw new Error("Enter the salesperson’s public name.");
    return { path: base, json };
  }
  const path = base + "/" + encodeURIComponent(request.id) + "/" + request.action;
  if (request.action === "pay") {
    const json: Body<"recordCommissionPayment"> = { month: request.month, paymentReference: text("reference") };
    if (!json.paymentReference) throw new Error("Enter a payment reference.");
    return { path, json };
  }
  return { path, json: request.json };
}

function CreateFields({ month }: { month: string }) {
  return <>
    <label>Public name<input name="name" required maxLength={80} autoComplete="off" /></label>
    <label>Referral code<input name="code" required pattern="[A-Za-z0-9]{4,20}" maxLength={20} autoComplete="off" />
      <small>Use 4–20 letters or digits. Customers see this code and name.</small>
    </label>
    <label>Effective from<input {...monthFields} defaultValue={month} /></label>
    <label>Rate (%)<input type="number" min="0" max="100" step="0.01" name="rate" required /></label>
  </>;
}

export function CommissionDialog({ request, close, csrfToken, refresh }: {
  request: Confirmation; close: () => void; csrfToken: string; refresh: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [invite, setInvite] = useState<Invite>();
  const [error, setError] = useState("");
  const [reload, setReload] = useState(false);
  useEffect(() => {
    const modal = dialog.current!;
    modal.showModal();
    return () => modal.close();
  }, []);

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || reload) return;
    if (!event.currentTarget.checkValidity()) {
      setError("Check the required fields, code format, month and rate.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const action = command(request, new FormData(event.currentTarget));
      const response = await sendStandard<Invite | { ok: true }>(prepareMutation(action), csrfToken);
      if ("token" in response) setInvite(response);
      else close();
      refresh();
    } catch (cause) {
      if (cause instanceof StandardProblem) {
        setReload(cause.denied || cause.uncertain || (request.action !== "create" && cause.stale));
        setError(cause.uncertain ? "The result is uncertain. Refresh and check the statement or team before retrying." : cause.message);
      } else setError(cause instanceof Error ? cause.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  }

  return <dialog ref={dialog} aria-labelledby="cc-title" onCancel={event => {
    event.preventDefault();
    if (!busy) close();
  }}>
    {invite ? <>
      <h2 id="cc-title">Private setup link</h2>
      <p>Copy this link now and send it only to the intended salesperson. It works once and expires in 72 hours.</p>
      <CopyLink path={"/sales/join#token=" + encodeURIComponent(invite.token)} />
      <button type="button" onClick={close}>Done</button>
    </> : <>
      <h2 id="cc-title">{request.title}</h2>
      <div className="cc-description">{request.description}</div>
      <form onSubmit={confirm} noValidate>
        {request.action === "create" && <CreateFields month={request.month} />}
        {request.action === "pay" && <label>Payment reference<input name="reference" required maxLength={120} /></label>}
        {error && <p role="alert" className="cc-note">{error}</p>}
        <div className="actions">
          <button className="button-secondary" type="button" onClick={close} disabled={busy}>Cancel</button>
          {reload ? <button type="button" onClick={() => { close(); refresh(); }}>Refresh report</button>
            : <button type="submit" disabled={busy}>{busy ? "Saving…" : request.button}</button>}
        </div>
      </form>
    </>}
  </dialog>;
}
