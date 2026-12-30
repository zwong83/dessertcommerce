import { RecordFacts } from "./record-facts";
import { useState, type FormEvent } from "react";
import { monthFields } from "./commission-actions";
import { money, monthName } from "./commission-model";
import { dateRange, income, parseTarget, type GrowthPerson } from "./sales-growth-model";
import { TargetProgress } from "./sales-performance";
import { prepareMutation, sendStandard, StandardProblem } from "./standard-api";
import { useLoadingToast } from "./loading-toast";

type TargetProps = {
  people: GrowthPerson[]; admin: boolean; month: string; csrfToken: string;
  refresh: () => void; pending: boolean;
};

function TargetSchedule({ person, month, admin, csrfToken, refresh, pending }: Omit<TargetProps, "people"> & { person: GrowthPerson }) {
  function existing(at: string) {
    const amount = person.targets.filter(t => t.month <= at).at(-1)?.amountMinor;
    return amount ? String(amount / 100) : "";
  }
  const [effective, setEffective] = useState(month);
  const [amount, setAmount] = useState(() => existing(month));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const amountMinor = parseTarget(amount);
  useLoadingToast(saving, "Saving target…");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!admin || amountMinor === null || pending || saving) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      await sendStandard(prepareMutation({
        path: "admin/commissions/people/" + encodeURIComponent(person.id) + "/targets",
        json: { month: effective, amountMinor, version: person.version },
      }), csrfToken);
      setSuccess((amountMinor ? "Target saved" : "Target cleared") + " from " + monthName(effective) + ".");
      refresh();
    } catch (cause) {
      setError(cause instanceof StandardProblem ? cause.message : "Unable to save this target. Refresh and try again.");
    } finally {
      setSaving(false);
    }
  }

  return <section className="cc-card">
    <h2>{admin ? "Set a monthly target" : "My target schedule"}</h2>
    <RecordFacts items={[["Salesperson", person.displayName], ["Referral code", person.code]]} />
    {person.targets.map(target => <div key={target.month} className="cc-row cc-line">
      From {monthName(target.month)}<strong>{target.amountMinor ? money(target.amountMinor) : "No target"}</strong>
    </div>)}
    {!person.targets.length && <p>No monthly target set.</p>}
    {admin && <>
      <form onSubmit={save}>
        <label>Effective from<input {...monthFields} value={effective} onChange={event => {
          setEffective(event.target.value);
          setAmount(existing(event.target.value));
          setSuccess("");
        }} /></label>
        <label>Monthly target (RM)<input type="number" inputMode="decimal" min="0" step="0.01" max="999999999.99"
          required value={amount} onChange={event => { setAmount(event.target.value); setSuccess(""); }} /></label>
        <button disabled={saving || pending || amountMinor === null}>{amountMinor === 0 ? "Clear target" : "Save target"}</button>
      </form>
      <p>Applies until the next scheduled change. Enter 0 to clear a target. Commission rates stay the same.</p>
      {success && <p role="status">{success}</p>}
      {error && <div role="alert" className="cc-note">{error} <button type="button" onClick={refresh}>Refresh</button></div>}
    </>}
  </section>;
}

export function SalesTargets({ people, ...props }: TargetProps) {
  const [selected, setSelected] = useState("");
  const person = people.find(p => p.id === selected) ?? people[0];
  if (!person) return null;
  const team = props.admin && people.length > 1;
  const columns = [team ? "Salesperson" : "Period", "Sales", "Goal", "Progress", "Remaining"];
  const rows = team ? people.map(p => ({ key: p.id, name: p.displayName + " · " + p.code, bucket: p.totals }))
    : person.points.map(bucket => ({ key: bucket.from, name: dateRange(bucket.from, bucket.to), bucket }));
  return <>
    <section className="cc-card">
      <h2>{team ? "Team progress" : "Progress by period"}</h2>
      <p>Goals are prorated by calendar day. A dash means a target is missing for part or all of the period.</p>
      <table className="cc-table"><thead><tr>{columns.map(col => <th key={col} scope="col">{col}</th>)}</tr></thead>
        <tbody>{rows.map(({ key, name, bucket }) => {
          const target = bucket.targetMinor, actual = income(bucket);
          return <tr key={key}>
            <td>{team ? <button type="button" className="button-secondary" aria-pressed={key === person.id}
              onClick={() => setSelected(key)}>{name}</button> : name}</td>
            <td data-col={columns[1]}>{money(actual)}</td>
            <td data-col={columns[2]}>{target ? money(target) : "—"}</td>
            <td data-col={columns[3]}><TargetProgress actual={actual} target={target} /></td>
            <td data-col={columns[4]}>{target ? money(Math.max(0, target - actual)) : "—"}</td>
          </tr>;
        })}</tbody>
      </table>
    </section>
    <TargetSchedule key={person.id} {...props} person={person} />
  </>;
}
