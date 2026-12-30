import { useId, useState } from "react";
import { Select } from "./select";
import { money, monthName, monthSeries, teamAmount, type CommissionReport, type Metric } from "./commission-model";

type ChartProps = { report: CommissionReport; admin: boolean; onMonth: (month: string) => void };
const names = { commissionMinor: "Commission", eligibleMinor: "Eligible sales" };
const shortMonth = (month: string) => monthName(month).slice(0, 3);
const axis = new Intl.NumberFormat("en-MY", { notation: "compact", maximumFractionDigits: 2 });

function MetricSelect({ title, metric, change }: {
  title: string; metric: Metric; change: (metric: Metric) => void;
}) {
  return <label className="report-filter">{title}<Select className="cc-filter-select" aria-label={title} value={metric} onChange={e => change(e.target.value as Metric)}>
    {Object.entries(names).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
  </Select></label>;
}

function Change({ points, current }: { points: ReturnType<typeof monthSeries>; current: boolean }) {
  if (current) return <span className="cc-change">In progress</span>;
  const value = points.at(-1)?.value;
  const previous = points.at(-2);
  if (previous?.value == null || value == null) return null;
  const delta = value - previous.value;
  const change = previous.value ? Math.abs(delta / previous.value * 100).toFixed(1) + "%" : money(Math.abs(delta));
  return <span className="cc-change" data-up={delta > 0}>
    {delta === 0 ? "No change" : (delta > 0 ? "↑ " : "↓ ") + change} vs {shortMonth(previous.month)}
  </span>;
}

function Trend({ report, onMonth }: Pick<ChartProps, "report" | "onMonth">) {
  const [metric, setMetric] = useState<Metric>("commissionMinor");
  const id = useId();
  const points = monthSeries(report.people, metric);
  const max = Math.max(100, ...points.map(p => p.value ?? 0));
  const unit = 10 ** Math.floor(Math.log10(max / 4)) / 4;
  const step = Math.ceil(max / (4 * unit)) * unit;
  const plot = points.map(({ month, value }, i) => ({
    month, value, x: (i + .5) * 100, y: value === null ? null : value / (4 * step) * 100,
  }));
  return <section className="cc-card">
    <div className="cc-row"><h2>Monthly trend</h2>
      <MetricSelect title="Trend metric" metric={metric} change={setMetric} />
    </div>
    {points.length ? <>
      <div className="cc-delta">
        <strong>{money(points.at(-1)?.value ?? null)}</strong><small>{shortMonth(report.month)} · MYR</small>
        <Change points={points} current={report.month === report.currentMonth} />
      </div>
      <div className="cc-plot">
        <div className="cc-graph" aria-hidden="true">
          {[0, 1, 2, 3, 4].map(i => <div className="cc-axis" key={i} style={{ bottom: i * 25 + "%" }}>
            <span>{axis.format(step * i / 100)}</span>
          </div>)}
          <svg viewBox={"0 0 " + plot.length * 100 + " 100"} preserveAspectRatio="none">
            <defs><linearGradient id={id} x2="0" y2="100" gradientUnits="userSpaceOnUse">
              <stop stopColor="var(--accent)" stopOpacity=".55" />
              <stop offset="1" stopColor="var(--accent)" stopOpacity=".04" />
            </linearGradient></defs>
            {plot.map(({ x, y, month }, i) => {
              const prev = plot[i - 1];
              if (prev?.y == null || y === null) return null;
              return <g key={month}>
                <polygon points={[prev.x, 100, prev.x, 100 - prev.y, x, 100 - y, x, 100].join(" ")} fill={"url(#" + id + ")"} />
                <line x1={prev.x} y1={100 - prev.y} x2={x} y2={100 - y} stroke="var(--cc-rose)" strokeWidth={3}
                  strokeDasharray={month === report.currentMonth ? "5 5" : undefined} vectorEffect="non-scaling-stroke" />
              </g>;
            })}
          </svg>
        </div>
        <div className="cc-months" role="group" aria-label="Select month">
          {plot.map(({ month, value, y }) => <button key={month} type="button" aria-pressed={report.month === month}
            aria-label={monthName(month) + " · " + money(value) + (month === report.currentMonth ? " to date" : "")}
            disabled={month < "2000-01"} onClick={() => onMonth(month)}>
            <span className="cc-mark">{y !== null && <i style={{ bottom: y + "%" }} />}</span>
            <span className="cc-readout">{money(value)}</span>
            <span className="cc-short">{shortMonth(month)}</span>
          </button>)}
        </div>
      </div>
      <details className="cc-figures"><summary>View monthly figures</summary>
        <table><thead><tr><th scope="col">Month</th><th scope="col">{names[metric]}</th></tr></thead>
          <tbody>{points.map(({ month, value }) => <tr key={month}>
            <td>{monthName(month)}{month === report.currentMonth && " to date"}</td>
            <td>{money(value)}</td>
          </tr>)}</tbody></table>
      </details>
    </> : <p className="cc-note">No monthly figures yet.</p>}
  </section>;
}

function SalesMix({ people, month }: CommissionReport) {
  const earned = people.flatMap(person => person.statement.lines.filter(line => line.status === "EARNED"));
  const total = earned.reduce((sum, line) => sum + line.eligibleMinor, 0);
  const catering = earned.reduce((sum, line) => sum + (line.kind === "CATERING" ? line.eligibleMinor : 0), 0);
  const share = total ? 100 * catering / total : 0;
  const tenths = Math.round(share * 10);
  return <section className="cc-card">
    <h2>Sales mix</h2><p>Eligible sales after delivery · {monthName(month)}</p>
    {total ? <div className="cc-mix">
      <div className="cc-donut">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="49" stroke="var(--accent)" fill="none" strokeWidth="16" />
          <circle cx="60" cy="60" r="49" stroke="var(--cc-rose)" fill="none" strokeWidth="16"
            pathLength="100" strokeDasharray={share + " 100"} />
        </svg>
        <strong>{earned.length}</strong><small>{earned.length === 1 ? "sale" : "sales"}</small>
      </div>
      <div>{[
        { title: "Catering", color: "rose", value: catering, pct: tenths / 10 },
        { title: "Normal orders", color: "coral", value: total - catering, pct: (1000 - tenths) / 10 },
      ].map(item => <div className="cc-key" key={item.title}>
        <div className="cc-row"><span><i className={"cc-swatch cc-" + item.color} />{item.title}</span><b>{item.pct}%</b></div>
        <strong>{money(item.value)}</strong>
      </div>)}</div>
    </div> : <p className="cc-note">No eligible sales yet for this month.</p>}
    <div className="cc-row cc-total">Eligible sales<strong>{money(total)}</strong></div>
  </section>;
}

export function CommissionCharts({ report, admin, onMonth }: ChartProps) {
  return <div className="cc-charts">
    <Trend report={report} onMonth={onMonth} />
    <SalesMix {...report} />
    {admin && <TeamCharts {...report} />}
  </div>;
}

function TeamCharts({ people, month, currentMonth }: CommissionReport) {
  const [metric, setMetric] = useState<Metric>("commissionMinor");
  const ranked = people.map(person => ({ ...person, value: person.statement[metric] }))
    .sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
  const max = ranked[0]?.value || 1;
  const total = teamAmount(people, "commissionMinor");
  const groups = [
    { status: "REVIEW", label: "Awaiting review", color: "ochre" },
    { status: "APPROVED", label: "Approved, unpaid", color: "rose" },
    { status: "PAID", label: "Paid", color: "pine" },
    { status: "ESTIMATE", label: "In progress", color: "coral" },
  ].filter(group => (group.status === "ESTIMATE") === (month >= currentMonth))
    .map(group => ({
      ...group,
      amount: teamAmount(people.filter(person => person.statement.status === group.status), "commissionMinor"),
    }));
  return <>
    <section className="cc-card">
      <div className="cc-row"><h2>Team comparison</h2>
        <MetricSelect title="Team comparison metric" metric={metric} change={setMetric} />
      </div>
      {ranked.map(({ id, value, displayName, code }) => <div key={id}>
        <div className="cc-row cc-rank"><span>{displayName} <small>· {code}</small></span><strong>{money(value)}</strong></div>
        <div className="cc-track" aria-hidden="true"><i className="cc-rose" style={{ width: (value ?? 0) * 100 / max + "%" }} /></div>
      </div>)}
      <p>{monthName(month)} · {names[metric].toLowerCase()} by salesperson</p>
    </section>
    <section className="cc-card"><h2>Commission status</h2>
      <p>{monthName(month)} · {money(total)} total before corrections</p>
      <div className="cc-track cc-payment" aria-hidden="true">
        {groups.map(({ amount, color }) => amount > 0 && <i key={color} className={"cc-" + color} style={{ width: amount * 100 / total + "%" }} />)}
      </div>
      {groups.map(({ label, amount, color }) => <div key={color} className="cc-row cc-line">
        <span><i className={"cc-swatch cc-" + color} />{label}</span><strong>{money(amount)}</strong>
      </div>)}
      {people.some(p => p.statement.commissionMinor === null) && <p>Totals exclude statements that need a rate.</p>}
    </section>
  </>;
}
