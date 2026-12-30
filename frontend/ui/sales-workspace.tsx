import { RecordFacts } from "./record-facts";
import { useState } from "react";
import { CommissionView, type DashboardProps } from "./commission-report";
import { money, monthName, percentage } from "./commission-model";
import { SalesTeam } from "./commission-team";
import { Referral, Status } from "./commission-statement";
import { combine, income, type GrowthQuery, type GrowthReport } from "./sales-growth-model";
import { GrowthCharts } from "./sales-growth-charts";
import { SalesFilters, SalesMetrics, SalesRanking } from "./sales-performance";
import { SalesTargets } from "./sales-targets";
import { Select } from "./select";

export type SalesView = "overview" | "performance" | "commission" | "team" | "targets" | "referral";
export type SalesProps = DashboardProps & { data: GrowthReport; view: SalesView; query: GrowthQuery };
type WorkspaceProps = SalesProps & {
  pending: boolean;
  navigate: (view: SalesView, query?: GrowthQuery, month?: string) => void;
  refresh: () => void;
};

export function SalesWorkspace({ initial, data, admin, csrfToken, pending, navigate, refresh, view, query }: WorkspaceProps) {
  const [personId, setPersonId] = useState("");
  const me = initial.people[0];
  if (!admin && (view === "team" || initial.people.length !== 1 || !me?.active || !me.joined ||
      data.people.length !== 1 || data.people[0].id !== me.id || !data.people[0].active || !data.people[0].joined)) {
    return <p>Sales access is unavailable.</p>;
  }

  const selected = admin && data.people.find(person => person.id === personId);
  const people = selected ? [selected] : data.people;
  const statements = selected ? { ...initial, people: initial.people.filter(p => p.id === selected.id) } : initial;
  const totals = people.length ? combine(people.map(p => p.totals)) : null;
  const tabs: Partial<Record<SalesView, string>> = {
    overview: "Overview", performance: "Sales performance", commission: admin ? "Commissions" : "My commission",
    ...(admin && { team: "Sales team" }), targets: admin ? "Sales targets" : "My targets",
    ...(!admin && { referral: "My referral" }),
  };

  return <div className="commissions sg-workspace" aria-busy={pending}>
    <div className="cc-row sg-title">
      <h1>{admin ? "Sales & Commissions" : "My sales & commission"}</h1>
      {admin ? view !== "team" && data.people.length > 0 &&
        <label className="report-filter">Salesperson<Select className="cc-filter-select" aria-label="Salesperson" value={selected ? selected.id : ""} onChange={e => setPersonId(e.target.value)}>
          <option value="">All salespeople</option>
          {data.people.map(p => <option key={p.id} value={p.id}>{p.displayName} · {p.code}</option>)}
        </Select></label> : <RecordFacts items={[["Salesperson", me.displayName], ["Referral code", view !== "referral" && me.code]]} />}
    </div>
    <nav className="sg-nav" aria-label="Sales workspace">
      {(Object.keys(tabs) as SalesView[]).map(key => <button key={key} type="button" disabled={pending}
        aria-pressed={view === key} onClick={() => {
          if (key === "team") setPersonId("");
          navigate(key);
        }}>{tabs[key]}</button>)}
    </nav>
    {view === "referral" && !admin ?
      <div className="cc-split">
        <Referral {...me} />
        <section className="cc-card">
          <h2>How referrals work</h2>
          <p>Share your link or code before the customer places an order or requests catering.</p>
          <p>Customers see your public name, <strong>{me.displayName}</strong>, when they apply your code.</p>
          <p>Completed, fully paid sales earn commission after delivery fees are deducted. You can’t refer yourself.</p>
        </section>
      </div>
      : view === "team" && admin ?
      <SalesTeam report={initial} csrfToken={csrfToken} refresh={refresh} pending={pending} manageOnly
        onSales={id => { setPersonId(id); navigate("overview"); }} />
      : view === "commission" ?
        <CommissionView initial={statements} admin={admin} csrfToken={csrfToken} refresh={refresh} pending={pending}
          onMonth={month => navigate("commission", query, month)} />
      : !totals ? <section className="cc-card">
        <h2>Start your sales team</h2>
        <p>Invite a salesperson to track their referred orders, set a target and review commissions.</p>
        <div className="actions"><button type="button" onClick={() => navigate("team")}>Set up sales team</button></div>
      </section> : <>
        <SalesFilters report={data} query={query} change={next => navigate(view, next)} />
        <SalesMetrics totals={totals} personal={!admin} />
        {view === "targets"
          ? <SalesTargets people={people} admin={admin} month={initial.currentMonth} csrfToken={csrfToken}
            refresh={refresh} pending={pending} />
          : <GrowthCharts people={people} interval={query.interval} detail={view === "performance"} />}
        {view === "overview" && (admin
          ? <SalesRanking people={people} teamSales={data.people.reduce((sum, p) => sum + income(p.totals), 0)} />
          : <div className="cc-split sg-personal">
              <section className="cc-card">
                <div className="cc-row"><h2>My commission</h2><Status status={me.statement.status} /></div>
                <strong className="cc-amount">{money(me.statement.commissionMinor)}</strong>
                <p>{monthName(initial.month)} · {me.statement.rateBps === null ? "Rate pending" :
                  percentage(me.statement.rateBps) + " of " + money(me.statement.eligibleMinor) + " eligible sales"}</p>
                <div className="actions"><button type="button" onClick={() => navigate("commission")}>View statement</button></div>
              </section>
              <Referral {...me} />
            </div>)}
        <small>Sales include delivery and reflect confirmed refunds. Commission excludes delivery and is calculated monthly.</small>
      </>}
  </div>;
}
