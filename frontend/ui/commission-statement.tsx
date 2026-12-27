import { useEffect, useState } from "react";
import { Select } from "./select";
import { localDate, money, monthName, percentage, type Person, type Statement } from "./commission-model";

const statuses = { ESTIMATE: "Estimate", REVIEW: "Review", APPROVED: "Approved", PAID: "Paid" };
const explanations = {
  ESTIMATE: "Month in progress",
  REVIEW: "Awaiting merchant review",
  APPROVED: "Approved · Payment pending",
  PAID: "Payment recorded by merchant",
};
const kinds = { STANDARD: "Normal order", CATERING: "Catering" };
const lineStatuses = { EARNED: "Earned", PENDING: "Pending", EXCLUDED: "Excluded", REVIEW: "Needs review" };

export function Status({ status }: Pick<Statement, "status">) {
  return <span className="cc-pill" data-done={status === "APPROVED" || status === "PAID"}>{statuses[status]}</span>;
}

export function Reconciliation({ statement: s }: { statement: Statement }) {
  const count = s.lines.filter(line => line.status === "EARNED").length;
  return <>
    <div className="cc-row cc-line">Completed sales · {count}<strong>{money(s.grossMinor)}</strong></div>
    <div className="cc-row cc-line">Less delivery<strong>− {money(s.deliveryMinor)}</strong></div>
    <div className="cc-row cc-total">Eligible sales<strong>{money(s.eligibleMinor)}</strong></div>
    <div className="cc-track cc-base" aria-hidden="true">
      <i className="cc-coral" style={{ width: s.grossMinor ? s.eligibleMinor / s.grossMinor * 100 + "%" : 0 }} />
      <i className="cc-ochre" style={{ width: s.grossMinor ? s.deliveryMinor / s.grossMinor * 100 + "%" : 0 }} />
    </div>
    <small><i className="cc-swatch cc-coral" />Eligible sales &nbsp; <i className="cc-swatch cc-ochre" />Delivery excluded</small>
    <div className="cc-row cc-line">Commission · {percentage(s.rateBps)}<strong>{money(s.commissionMinor)}</strong></div>
    <div className="cc-row cc-line">Earlier corrections<strong>{money(s.adjustmentMinor)}</strong></div>
    {s.adjustments.map(item => <p key={item.month}>
      {monthName(item.month)} at {percentage(item.rateBps)} · {item.references.join(", ")} · {money(item.amountMinor)}
    </p>)}
    <div className="cc-row cc-total">Amount payable<strong>{money(s.payableMinor)}</strong></div>
    {s.issues.map(issue => <p key={issue} className="cc-note">{issue}</p>)}
  </>;
}

export function PersonalSummary({ statement: s }: Person) {
  return <div className="cc-summary">
    <section className="cc-card cc-hero">
      <div>
        <div className="cc-row"><span className="eyebrow">Monthly commission</span><Status status={s.status} /></div>
        <strong className="cc-amount">{money(s.commissionMinor)}</strong>
        <small>{money(s.eligibleMinor)} eligible × {percentage(s.rateBps)}</small>
      </div>
      <footer><small>{explanations[s.status]} · {s.paidAt ? localDate(s.paidAt) : monthName(s.month)}</small></footer>
    </section>
    <section className="cc-card"><h2>How it adds up</h2><Reconciliation statement={s} /></section>
  </div>;
}

export function SalesBreakdown({ statement }: Person) {
  const [filter, setFilter] = useState("ALL");
  const rows = statement.lines.filter(line => filter === "ALL" || filter === line.kind);
  const columns = ["Reference", "Completed (MYT)", "Sales", "Delivery", "Eligible", "Status"];
  return <section className="cc-card">
    <div className="cc-row"><h2>Sales breakdown</h2>
      <Select className="cc-filter-select" aria-label="Filter sales" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="ALL">All</option><option value="STANDARD">Normal orders</option><option value="CATERING">Catering</option>
      </Select>
    </div>
    {rows.length ? <table className="cc-table">
      <thead><tr>{columns.map(name => <th scope="col" key={name}>{name}</th>)}</tr></thead>
      <tbody>{rows.map(line => <tr key={line.kind + line.reference}>
        <td><b>{line.reference}</b><small>{kinds[line.kind]}</small></td>
        <td data-col={columns[1]}>{line.completedAt ? localDate(line.completedAt) : "—"}</td>
        <td data-col={columns[2]}>{money(line.grossMinor)}</td>
        <td data-col={columns[3]}>{money(line.deliveryMinor)}</td>
        <td data-col={columns[4]}><strong>{money(line.eligibleMinor)}</strong></td>
        <td data-col={columns[5]}><div>{lineStatuses[line.status]}{line.reason && <small>{line.reason}</small>}</div></td>
      </tr>)}</tbody>
    </table> : <p className="cc-note">No matching sales this month.</p>}
    {filter !== "ALL" && <p>Filtering the list leaves monthly totals unchanged.</p>}
    {rows.some(line => line.kind === "CATERING") && <details>
      <summary>How is catering counted?</summary>
      <p>Deposits and balances count together as one sale when the event is complete and fully paid. Delivery is deducted once.</p>
    </details>}
  </section>;
}

export function CopyLink({ path, code }: { path: string; code?: string }) {
  const [origin, setOrigin] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const link = origin + path;
  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage(label + " copied.");
    } catch {
      setMessage("Select and copy the " + label.toLowerCase() + " manually.");
    }
  }
  async function share() {
    if (!navigator.share) return copy(link, "Link");
    try {
      await navigator.share({ url: link });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setMessage("Use Copy link to share manually.");
    }
  }
  return <div className="cc-copy">
    <label>{code ? "Referral link" : "Private setup link"}
      <input value={link} readOnly onFocus={event => event.target.select()} />
    </label>
    <div className="actions">
      {code && <><strong>{code}</strong>
        <button className="button-secondary" type="button" onClick={() => copy(code, "Code")}>Copy code</button>
      </>}
      <button type="button" disabled={!origin} onClick={() => copy(link, "Link")}>Copy link</button>
      {code && origin && typeof navigator.share === "function" &&
        <button className="button-secondary" type="button" onClick={share}>Share link</button>}
    </div>
    <p role="status">{message}</p>
  </div>;
}

export function Referral({ code }: Person) {
  return <section className="cc-card"><h2>Share my referral</h2>
    <p>Your customer can follow the link or enter the code.</p>
    <CopyLink code={code} path={"/r/" + encodeURIComponent(code)} />
  </section>;
}
