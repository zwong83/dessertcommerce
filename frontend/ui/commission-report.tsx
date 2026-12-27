import { CommissionCharts } from "./commission-charts";
import { SalesTeam, TeamStats } from "./commission-team";
import { money, monthName, percentage, type CommissionReport, type Person } from "./commission-model";
import { PersonalSummary, Referral, SalesBreakdown, Status } from "./commission-statement";

export type DashboardProps = { initial: CommissionReport; admin: boolean; csrfToken: string };
type ViewProps = DashboardProps & { onMonth: (month: string) => void; refresh: () => void; pending: boolean };

export function CommissionView({ initial, admin, csrfToken, refresh, pending, onMonth }: ViewProps) {
  const person = initial.people[0];
  if (!admin && (initial.people.length !== 1 || !person?.active || !person.joined)) {
    return <p>Sales access is unavailable.</p>;
  }
  return <>
    <div className="page-heading">
      <div>
        <h2>{admin ? "Team commissions" : "My commission"}</h2>
        <p>{admin ? "Review referrals, set individual rates and approve each statement." : "Only fully paid, completed sales count."}</p>
      </div>
      <form key={initial.month} onSubmit={event => {
        event.preventDefault();
        onMonth(String(new FormData(event.currentTarget).get("month")));
      }}>
        <label>Statement month
          <input required type="month" name="month" defaultValue={initial.month}
            min="2000-01" max={initial.currentMonth} pattern="20[0-9]{2}-(0[1-9]|1[012])" />
        </label>
        <button disabled={pending}>{pending ? "Loading…" : "View"}</button>
      </form>
    </div>
    {admin ? <TeamStats {...initial} /> : <PersonalSummary {...person} />}
    <CommissionCharts report={initial} admin={admin} onMonth={onMonth} />
    {admin ? <SalesTeam report={initial} csrfToken={csrfToken} refresh={refresh} pending={pending} /> : <>
      <SalesBreakdown key={initial.month} {...person} />
      <History person={person} onMonth={onMonth} />
      <Referral {...person} />
    </>}
  </>;
}

function History({ person, onMonth }: { person: Person; onMonth: (month: string) => void }) {
  return <section className="cc-card">
    <h2>My commission history</h2>
    <p>Amounts before corrections. Select a month to review the final amount payable.</p>
    <table className="cc-table">
      <thead><tr>{["Month", "Eligible sales", "Rate", "Commission", "Status"].map(col =>
        <th scope="col" key={col}>{col}</th>)}</tr></thead>
      <tbody>{[...person.trend].reverse().filter(p => p.month >= "2000-01").map(p => <tr key={p.month}>
        <td><button type="button" className="button-secondary" onClick={() => onMonth(p.month)}>{monthName(p.month)}</button></td>
        <td data-col="Eligible sales">{money(p.eligibleMinor)}</td>
        <td data-col="Rate">{percentage(p.rateBps)}</td>
        <td data-col="Commission">{money(p.commissionMinor)}</td>
        <td data-col="Status"><Status status={p.status} /></td>
      </tr>)}</tbody>
    </table>
  </section>;
}
