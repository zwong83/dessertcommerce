import { useEffect, useState } from "react";
import { Icon } from "./icons";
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
      <label className="report-filter">Filter sales by order type<Select className="cc-filter-select" aria-label="Filter sales by order type" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="ALL">All</option><option value="STANDARD">Normal orders</option><option value="CATERING">Catering</option>
      </Select></label>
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
  const [copied, setCopied] = useState<"Code" | "Link" | null>(null);
  const [error, setError] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  useEffect(() => {
    if (!copied) return;
    const timeout = window.setTimeout(() => setCopied(null), 2000);
    return () => window.clearTimeout(timeout);
  }, [copied]);
  const link = origin + path;
  async function copy(value: string, label: "Code" | "Link") {
    setError("");
    setCopied(null);
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
    } catch {
      setError(code && label === "Link"
        ? "Couldn’t copy the link. Try again or give the customer your referral code."
        : "Select and copy the " + label.toLowerCase() + " manually.");
    }
  }
  async function share() {
    if (!navigator.share) return copy(link, "Link");
    setError("");
    try {
      await navigator.share({ url: link });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setError("Copy the referral link to share it manually.");
    }
  }
  function copyButton(label: "Code" | "Link", value: string) {
    const done = copied === label;
    return <button className={label === "Code" ? "button-quiet" : "button-secondary"} type="button" disabled={label === "Link" && !origin}
      aria-label={label === "Code" ? "Copy code" : "Copy link"} data-copied={done}
      onClick={() => copy(value, label)}>
      <Icon name={done ? "check" : "copy"} size={16} />
      {done ? "Copied" : label === "Code" ? "Copy" : "Copy link"}
    </button>;
  }

  if (!code) return <div className="cc-copy">
    <label>Private setup link
      <input value={link} readOnly onFocus={event => event.target.select()} />
    </label>
    <div className="actions">
      <button type="button" disabled={!origin} onClick={() => copy(link, "Link")}>Copy link</button>
    </div>
    <p role="status">{error || (copied && "Link copied.")}</p>
  </div>;

  return <div className="cc-referral">
    <div className="cc-referral-row">
      <div>
        <span>Referral code</span>
        <strong>{code}</strong>
      </div>
      {copyButton("Code", code)}
    </div>
    <div className="cc-referral-actions">
      {copyButton("Link", link)}
      {origin && typeof navigator.share === "function" &&
        <button type="button" onClick={share}><Icon name="upload" size={18} /> Share link</button>}
    </div>
    <span className="visually-hidden" role="status">{copied && copied + " copied."}</span>
    {error && <p role="alert">{error}</p>}
  </div>;
}

export function Referral({ code }: Person) {
  return <section className="cc-card"><h2>Share my referral</h2>
    <p>Send customers your link or give them your code to enter at checkout.</p>
    <CopyLink code={code} path={"/r/" + encodeURIComponent(code)} />
  </section>;
}
