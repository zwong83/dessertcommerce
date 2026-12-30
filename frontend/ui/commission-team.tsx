import { RecordFacts } from "./record-facts";
import { useState } from "react";
import { CommissionDialog, monthFields, type Ask } from "./commission-actions";
import { localDate, money, monthName, nextRate, parseRate, percentage, previewRates,
  teamAmount, type CommissionReport, type Person } from "./commission-model";
import { Reconciliation, SalesBreakdown, Status } from "./commission-statement";

type DetailProps = { person: Person; ask: Ask };

export function TeamStats({ people }: CommissionReport) {
  return <div className="cc-stats">
    <div className="cc-card"><small>Referred sales</small><strong>{money(teamAmount(people, "grossMinor"))}</strong></div>
    <div className="cc-card"><small>Delivery excluded</small><strong>{money(teamAmount(people, "deliveryMinor"))}</strong></div>
    <div className="cc-card"><small>Team commission</small><strong>{money(teamAmount(people, "commissionMinor"))}</strong>
      {people.some(p => p.statement.commissionMinor === null) && <small>Excludes missing rates</small>}
    </div>
  </div>;
}

function RateSchedule({ person, ask, currentMonth }: DetailProps & { currentMonth: string }) {
  const { statement, rates, id, displayName, version } = person;
  const locked = statement.status === "APPROVED" || statement.status === "PAID";
  const initial = locked ? currentMonth : statement.month;
  function rateAt(month: string) {
    const rate = rates.filter(rate => rate.month <= month).at(-1);
    return rate ? String(rate.rateBps / 100) : "";
  }
  const [month, setMonth] = useState(initial);
  const [rate, setRate] = useState(() => rateAt(initial));
  const bps = parseRate(rate);
  const valid = bps !== null && /^20\d{2}-(0[1-9]|1[012])$/.test(month);
  const until = nextRate(person, month);
  const preview = !valid ? "Enter a month and a rate from 0 to 100 with up to two decimal places." : <>
    <strong>{percentage(bps)} from {monthName(month)}{until && " until " + monthName(until)}</strong>
    {previewRates(person, month, bps).map(change => <div key={change.month}>
      {monthName(change.month)} · {money(change.before)} → {money(change.after)}
    </div>)}
    <div>Estimates use the months in the chart. Approved and paid months are locked.</div>
  </>;
  return <section className="cc-card">
    <div className="eyebrow">Individual rate</div><h2>Rate schedule</h2>
    {rates.map(rate => <div key={rate.month} className="cc-row cc-line">From {monthName(rate.month)}<strong>{percentage(rate.rateBps)}</strong></div>)}
    <form onSubmit={event => {
      event.preventDefault();
      if (valid) ask({
        action: "rates", id, json: { month, rateBps: bps, version },
        title: "Save rate for " + displayName + "?", description: preview, button: "Save rate",
      });
    }}>
      <label>Effective from<input {...monthFields} value={month} onChange={event => {
        setMonth(event.target.value);
        setRate(rateAt(event.target.value));
      }} /></label>
      <label>Rate (%)<input value={rate} onChange={event => setRate(event.target.value)} type="number" required min="0" max="100" step="0.01" /></label>
      <button disabled={!valid || (locked && month === statement.month)}>Save rate</button>
    </form>
    <div className="cc-note" aria-live="polite">{preview}</div>
    <p>The rate stays in effect until the next scheduled change.</p>
  </section>;
}

function Membership({ person, ask }: DetailProps) {
  const { id, active, joined, version, displayName, code } = person;
  const action = active ? "Suspend" : "Reactivate";
  return <section className="cc-card">
    <h2>Sales access</h2>
    <RecordFacts layout="rows" items={[["Salesperson", displayName], ["Referral code", code], ["Account status", !active ? "Suspended" : joined ? "Active" : "Setup required"]]} />
    {!joined && active && <p>Share a private setup link so this person can create a dedicated salesperson login.</p>}
    <div className="actions">
      {!joined && active && <button type="button" onClick={() => ask({
        action: "invite", id, json: { version }, title: "New setup link for " + displayName + "?",
        description: "This replaces the previous private link.", button: "Create link",
      })}>New setup link</button>}
      <button type="button" className="button-secondary" onClick={() => ask({
        action: "active", id, json: { active: !active, version }, title: action + " " + displayName + "?",
        description: active ? "This stops new referrals and sales access. Existing credits remain." :
          joined ? "This restores sales access and referrals." : "Create a new setup link after reactivation.",
        button: action,
      })}>{action}</button>
    </div>
  </section>;
}

function StatementReview({ person, ask, pending }: DetailProps & { pending: boolean }) {
  const { id, displayName, joined, statement } = person;
  const { status, month, reviewToken, payableMinor, issues, paidAt, paymentReference } = statement;
  const summary = displayName + " · " + monthName(month) + " · " + money(payableMinor);
  const approvable = status === "REVIEW" && joined && !issues.length && statement.rateBps !== null &&
    payableMinor !== null && payableMinor >= 0;
  return <section className="cc-card">
    <div className="cc-row"><div className="eyebrow">Statement · {monthName(month)}</div><Status status={status} /></div>
    <h2>{displayName}</h2>
    <Reconciliation statement={statement} />
    <a className="cc-details" href="#commission-lines">Review sales breakdown</a>
    {pending && <p role="status">Refreshing statement…</p>}
    {!pending && approvable && <button type="button" onClick={() => ask({
      action: "approve", id, json: { month, reviewToken }, title: "Approve statement?",
      description: summary + ". This locks the calculation for this month.", button: "Approve",
    })}>Approve statement</button>}
    {!pending && status === "APPROVED" && <button type="button" onClick={() => ask({
      action: "pay", id, month, title: "Record outside payment?",
      description: summary + ". Confirm only after paying outside Gather Dessert. No money will be sent.", button: "Record payment",
    })}>Record payment</button>}
    {status === "PAID" && <p className="cc-note">Paid {paidAt && localDate(paidAt)} · {paymentReference} · Statement locked.</p>}
    {status === "ESTIMATE" && <p className="cc-note">Review this statement after month end.</p>}
  </section>;
}

export function SalesTeam({ report, csrfToken, refresh, pending, manageOnly, onSales }: {
  manageOnly?: boolean; onSales?: (id: string) => void;
  report: CommissionReport; csrfToken: string; refresh: () => void; pending: boolean;
}) {
  const { people, currentMonth, month } = report;
  const [selected, select] = useState("");
  const [request, ask] = useState<Parameters<Ask>[0]>();
  const person = people.find(person => person.id === selected) ?? people[0];
  const columns = ["Salesperson", "Eligible sales", "Rate", "Commission", "Statement", "Details"];
  return <>
    <section className="cc-card">
      <div className="cc-row">
        <h2>Sales team</h2>
        <button type="button" disabled={pending} onClick={() => ask({
          action: "create", month: currentMonth, title: "Invite salesperson", button: "Create setup link",
          description: "Send the private link only to this salesperson. They’ll create their own salesperson username and password.",
        })}>Invite salesperson</button>
      </div>
      {people.length ? <table className="cc-table">
        <thead><tr>{columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
        <tbody>{people.map(p => <tr key={p.id}>
          <td><b>{p.displayName}</b><small>Code {p.code}{!p.active ? " · Suspended" : !p.joined ? " · Setup required" : ""}</small></td>
          <td data-col={columns[1]}>{money(p.statement.eligibleMinor)}</td>
          <td data-col={columns[2]}>{percentage(p.statement.rateBps)}</td>
          <td data-col={columns[3]}><strong>{money(p.statement.commissionMinor)}</strong></td>
          <td data-col={columns[4]}><Status status={p.statement.status} /></td>
          <td data-col={columns[5]}>
            {onSales && <button type="button" className="button-quiet" onClick={() => onSales(p.id)}>View sales</button>}
            <button type="button" className="button-secondary" aria-label={"Select " + p.displayName + " · " + p.code}
              aria-pressed={person.id === p.id} onClick={() => select(p.id)}>
              {person.id === p.id ? "Selected" : "Select"}
            </button>
          </td>
        </tr>)}</tbody>
      </table> : <p className="cc-note">Invite your first salesperson to set a rate and create a referral code.</p>}
      <p>Direct sales are unassigned and excluded from this table.</p>
    </section>
    {person && <div key={person.id + month} className="cc-selected">
      <div className="cc-split">
        {manageOnly ? <Membership person={person} ask={ask} />
          : <StatementReview person={person} ask={ask} pending={pending} />}
        <div className="cc-settings" inert={pending}>
          <RateSchedule key={person.version + person.statement.status} person={person} ask={ask} currentMonth={currentMonth} />
          {!manageOnly && <Membership person={person} ask={ask} />}
        </div>
      </div>
      {!manageOnly && <div id="commission-lines"><SalesBreakdown {...person} /></div>}
    </div>}
    {request && <CommissionDialog request={request} csrfToken={csrfToken} refresh={refresh} close={() => ask(undefined)} />}
  </>;
}
