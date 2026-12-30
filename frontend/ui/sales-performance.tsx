import { useState, type FormEvent } from "react";
import { DateInput } from "./date-input";
import { Icon } from "./icons";
import { Select } from "./select";
import { money } from "./commission-model";
import { dateRange, growth, income, type Comparison, type GrowthBucket, type GrowthInterval,
  type GrowthPerson, type GrowthQuery, type GrowthReport } from "./sales-growth-model";

const intervals: Record<GrowthInterval, string> = {
  day: "Daily", week: "Weekly", month: "Monthly", quarter: "Quarterly", year: "Yearly", custom: "Custom",
};
const adjacentLabels: Partial<Record<GrowthInterval, string>> = {
  day: "Day over day", week: "Week over week", month: "Month over month", quarter: "Quarter over quarter",
};

export function SalesFilters({ report, query, change }: {
  report: GrowthReport; query: GrowthQuery; change: (query: GrowthQuery) => void;
}) {
  const [error, setError] = useState("");
  function choose(interval: GrowthInterval) {
    const comparison = query.comparison === "adjacent" && !adjacentLabels[interval] ? "previous" : query.comparison;
    if (interval !== "custom") return change({ interval, comparison });
    const earliest = new Date(Date.parse(report.today) - 29 * 86400000).toISOString().slice(0, 10);
    change({ interval, comparison, from: earliest, to: report.today });
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const from = String(data.get("from")), to = String(data.get("to"));
    const elapsed = Date.parse(to) - Date.parse(from);
    if (!(elapsed >= 0 && elapsed < 366 * 86400000)) return setError("Choose 1 to 366 days, starting with the earlier date.");
    setError("");
    change({ ...query, from, to });
  }
  return <section className="sg-filters" aria-label="Sales period">
    <div className="cc-row">
      <div className="sales-period-field"><span>Time interval</span>
        <div className="sg-periods" role="group" aria-label="Time interval">
          {(Object.keys(intervals) as GrowthInterval[]).map(interval =>
            <button type="button" key={interval} aria-pressed={query.interval === interval}
              onClick={() => { if (query.interval !== interval) choose(interval); }}>{intervals[interval]}</button>)}
        </div>
      </div>
      <label className="sg-compare-field"><span>Compare with</span>
        <Select aria-label="Compare with" value={query.comparison} onChange={e => change({ ...query, comparison: e.target.value as Comparison })}>
          <option value="previous" data-description="The same length of time immediately before this period.">Previous period</option>
          <option value="year" data-description="The corresponding dates one year earlier.">Previous year</option>
          {adjacentLabels[query.interval] && <option value="adjacent"
            data-description={`Compare each ${query.interval} with the one before it.`}>{adjacentLabels[query.interval]}</option>}
        </Select>
      </label>
    </div>
    {query.interval === "custom" && <form onSubmit={submit}>
      <label>From<DateInput name="from" type="date" required min="2000-01-01" max={report.today} defaultValue={query.from} /></label>
      <label>To<DateInput name="to" type="date" required min="2000-01-01" max={report.today} defaultValue={query.to} /></label>
      <button>Apply dates</button>
      {error && <p role="alert">{error}</p>}
    </form>}
    <div className="sg-period-label" aria-live="polite"><Icon name="calendar" size={16} />
      <b>{dateRange(report.from, report.to)}</b><small>vs {dateRange(report.previousFrom, report.previousTo)} · MYT{query.interval !== "custom" && " · Complete periods"}</small>
    </div>
  </section>;
}

function Delta({ value, previous }: { value: number; previous: number }) {
  if (!previous) return <small>No baseline</small>;
  return <span className="sg-change" data-direction={Math.sign(value - previous)}>{growth(value, previous)}</span>;
}

export function TargetProgress({ actual, target }: { actual: number; target: number | null }) {
  if (!target) return <small>Not set</small>;
  return <div className="sg-progress">
    <progress max={target} value={Math.min(actual, target)} aria-label="Sales target progress" />
    <b>{(100 * actual / target).toFixed(1)}%</b>
  </div>;
}

export function SalesMetrics({ totals, personal = false }: { totals: GrowthBucket; personal?: boolean }) {
  const sales = income(totals);
  const diff = sales - totals.previousMinor;
  return <div className="sg-metrics" aria-live="polite">
    <div className="cc-card"><b>{personal ? "My referred sales" : "Referred sales"}</b>
      <strong>{money(sales)}</strong><small>Previously {money(totals.previousMinor)}</small></div>
    <div className="cc-card"><b>Sales growth</b>
      <strong data-direction={Math.sign(diff)}>{growth(sales, totals.previousMinor)}</strong>
      <small>{!totals.previousMinor ? "No previous sales" : (diff > 0 ? "+" : "") + money(diff)}</small></div>
    <div className="cc-card"><b>Completed orders</b>
      <strong>{totals.count.toLocaleString("en-MY")}</strong>
      <div>{totals.previousCount > 0 && <Delta value={totals.count} previous={totals.previousCount} />} <small>Previously {totals.previousCount.toLocaleString("en-MY")}</small></div></div>
    <div className="cc-card"><b>{personal ? "My sales target" : "Sales target"}</b>
      {totals.targetMinor ? <><TargetProgress actual={sales} target={totals.targetMinor} />
        <small>Goal {money(totals.targetMinor)}</small></> : <><strong>—</strong><small>{personal ? "No goal for this period" : "Missing targets"}</small></>}
    </div>
  </div>;
}

export function SalesRanking({ people, teamSales }: { people: GrowthPerson[]; teamSales: number }) {
  const columns = ["Salesperson", "Referred sales", "Previous", "Growth", "Team share"];
  const ranked = [...people].sort((a, b) => income(b.totals) - income(a.totals));
  return <section className="cc-card">
    <div className="cc-row"><h2>Sales by salesperson</h2><small>Fully paid and completed · Includes delivery</small></div>
    <table className="cc-table"><thead><tr>{columns.map(col => <th key={col} scope="col">{col}</th>)}</tr></thead>
      <tbody>{ranked.map(({ id, displayName, code, totals }) => {
        const sales = income(totals);
        return <tr key={id}>
          <td><b>{displayName}</b><small>{code}</small></td>
          <td data-col={columns[1]}><div className="sg-figure">
            <progress aria-hidden="true" max={income(ranked[0].totals) || 1} value={sales} /><b>{money(sales)}</b>
          </div></td>
          <td data-col={columns[2]}>{money(totals.previousMinor)}</td>
          <td data-col={columns[3]}><Delta value={sales} previous={totals.previousMinor} /></td>
          <td data-col={columns[4]}>{teamSales ? (sales * 100 / teamSales).toFixed(1) + "%" : "—"}</td>
        </tr>;
      })}</tbody>
    </table>
  </section>;
}
