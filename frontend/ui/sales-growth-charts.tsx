import { useId, useState } from "react";
import { localDate, money } from "./commission-model";
import { combine, dateRange, growth, income, type GrowthBucket, type GrowthInterval, type GrowthPerson } from "./sales-growth-model";

type ChartProps = { people: GrowthPerson[]; interval: GrowthInterval; detail: boolean };
const axis = new Intl.NumberFormat("en-MY", { notation: "compact", maximumFractionDigits: 2 });

function periodLabel(from: string, to: string, interval: GrowthInterval) {
  if (interval === "quarter") return "Q" + Math.ceil(Number(from.slice(5, 7)) / 3) + " ’" + from.slice(2, 4);
  return dateRange(from, to);
}

function axisLabel(from: string, interval: GrowthInterval, label: string) {
  if (interval === "year" || interval === "quarter") return label;
  if (interval === "month") return label.split(" ")[0];
  return localDate(from).slice(0, -5);
}

function series(people: GrowthPerson[], interval: GrowthInterval) {
  return (people[0]?.points ?? []).map((_, index) => {
    const point = combine(people.map(person => person.points[index]));
    const label = periodLabel(point.from, point.to, interval);
    return {
      ...point,
      sales: income(point),
      tick: axisLabel(point.from, interval, label),
      label,
      previous: periodLabel(point.previousFrom, point.previousTo, interval),
    };
  });
}

type SeriesProps = { points: ReturnType<typeof series> };

function Change({ point }: { point: GrowthBucket }) {
  const value = income(point);
  const change = growth(value, point.previousMinor);
  if (!point.previousMinor) return <span>{change}</span>;
  return <span className="sg-change" data-direction={Math.sign(value - point.previousMinor)}>{change}</span>;
}

function Trend({ points }: SeriesProps) {
  const gradient = useId();
  const [selected, setSelected] = useState(points.length - 1);
  const active = points[selected];
  const max = Math.max(...points.flatMap(p => [p.sales, p.previousMinor])) || 100;
  const unit = Math.max(1, 10 ** Math.floor(Math.log10(max / 4)));
  const step = Math.ceil(max / (4 * unit)) * unit;
  const height = (value: number) => value * 100 / (4 * step);
  const path = (field: "sales" | "previousMinor") =>
    points.map((p, i) => (i ? "L" : "M") + (i + .5) * 100 + " " + (100 - height(p[field]))).join(" ");
  return <section className="cc-card">
    <div className="cc-row"><h2>Sales growth</h2><small>MYR</small></div>
    <div className="gc-legend"><span><i />Selected period</span><span><i />Comparison</span></div>
    <div className="cc-plot">
      <div className="cc-graph" aria-hidden="true">
        {[0, 1, 2, 3, 4].map(i => <div className="cc-axis" key={i} style={{ bottom: i * 25 + "%" }}>
          <span>{axis.format(i * step / 100)}</span>
        </div>)}
        <svg viewBox={"0 0 " + points.length * 100 + " 100"} preserveAspectRatio="none">
          <defs><linearGradient id={gradient} x2="0" y2="100" gradientUnits="userSpaceOnUse">
            <stop stopColor="var(--accent)" stopOpacity=".54" />
            <stop offset="1" stopColor="var(--accent)" stopOpacity=".04" />
          </linearGradient></defs>
          <path d={path("sales") + "V100H50Z"} fill={"url(#" + gradient + ")"} />
          <path d={path("previousMinor")} fill="none" vectorEffect="non-scaling-stroke"
            stroke="var(--gc-prior)" strokeWidth={2} strokeDasharray="5 5" />
          <path d={path("sales")} fill="none" vectorEffect="non-scaling-stroke"
            stroke="var(--cc-rose)" strokeWidth={3} strokeLinejoin="round" />
        </svg>
      </div>
      <div className="cc-months" role="group" aria-label="Sales by period">
        {points.map((p, index) => {
          const select = () => setSelected(index);
          return <button type="button" key={p.from} aria-pressed={active === p}
            aria-label={`${p.label} · ${money(p.sales)} compared with ${p.previous} · ${money(p.previousMinor)}`}
            onPointerEnter={select} onFocus={select} onClick={select}>
            <span className="cc-mark">
              <b style={{ bottom: height(p.previousMinor) + "%" }} />
              {active === p && <span style={{ height: height(p.sales) + "%" }} />}
              <i style={{ bottom: height(p.sales) + "%" }} />
            </span>
            <span className="gc-tick">{p.tick}</span>
          </button>;
        })}
      </div>
    </div>
    <div className="gc-info">
      <b>{active.label}</b><strong>{money(active.sales)}</strong>
      <small>vs {active.previous} · {money(active.previousMinor)}</small><Change point={active} />
    </div>
  </section>;
}

function SalesMix({ people }: Pick<ChartProps, "people">) {
  const totals = combine(people.map(person => person.totals));
  const { normalMinor: normal, cateringMinor: catering } = totals;
  const total = income(totals);
  const share = total ? normal * 100 / total : 0;
  const parts = [
    { name: "Normal orders", amount: normal, percent: Math.round(share), color: "cc-rose" },
    { name: "Catering", amount: catering, percent: total ? 100 - Math.round(share) : 0, color: "cc-ochre" },
  ];
  return <section className="cc-card gc-mix">
    <h2>Sales mix</h2><small>Share of referred sales</small>
    <div className="gc-ring" aria-hidden="true"
      style={{ background: total ? `conic-gradient(var(--cc-rose) ${share}%, var(--gc-gold) 0)` : undefined }}>
      <div>{total ? <><b>{Math.round(share)}%</b><small>Normal orders</small></> : <small>No sales</small>}</div>
    </div>
    {parts.map(({ name, amount, percent, color }) => <div key={name} className="gc-part">
      <span><i className={"cc-swatch " + color} />{name}</span>
      <b>{money(amount)}</b><span>{percent}%</span>
    </div>)}
  </section>;
}

function OrderTypes({ points }: SeriesProps) {
  const max = Math.max(1, ...points.map(p => p.sales));
  return <section className="cc-card">
    <h2>Sales by order type</h2>
    <div className="gc-legend">
      <span><b className="cc-swatch cc-rose" />Normal orders</span>
      <span><b className="cc-swatch cc-ochre" />Catering</span>
    </div>
    {points.map(p => <div key={p.from} className="gc-bar">
      <span>{p.tick}</span>
      <div className="cc-track" aria-hidden="true">
        <i className="cc-rose" style={{ width: p.normalMinor * 100 / max + "%" }} />
        <i className="cc-ochre" style={{ width: p.cateringMinor * 100 / max + "%" }} />
      </div>
      <b>{money(p.sales)}</b>
    </div>)}
  </section>;
}

function Breakdown({ points }: SeriesProps) {
  return <section className="cc-card">
    <h2>Period breakdown</h2>
    <table className="cc-table">
      <thead><tr>
        {["Period", "Normal orders", "Catering", "Total sales", "Comparison", "Growth"].map(name =>
          <th key={name} scope="col">{name}</th>)}
      </tr></thead>
      <tbody>{points.map(p => <tr key={p.from}>
        <td>{p.label}</td>
        <td data-col="Normal orders">{money(p.normalMinor)}</td>
        <td data-col="Catering">{money(p.cateringMinor)}</td>
        <td data-col="Total sales">{money(p.sales)}</td>
        <td data-col="Comparison">{money(p.previousMinor)}</td>
        <td data-col="Growth"><Change point={p} /></td>
      </tr>)}</tbody>
    </table>
  </section>;
}

export function GrowthCharts({ people, interval, detail }: ChartProps) {
  const points = series(people, interval);
  if (!points.length) return null;
  const last = points[points.length - 1];
  // A new filter or view starts with its latest period selected.
  const selection = [detail, interval, points.length, people.length === 1 ? people[0].id : "team",
    points[0].from, last.to, last.previousFrom].join("/");
  return <div className="gc-charts" data-detail={detail}>
    <Trend key={selection} points={points} />
    {detail ? <><OrderTypes points={points} /><Breakdown points={points} /></> : <SalesMix people={people} />}
  </div>;
}
