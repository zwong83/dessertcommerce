import type { ReactNode } from "react";

type Fact = readonly [label: string, value: ReactNode];

export function RecordFacts({ items, layout = "columns" }: {
  items: readonly Fact[];
  layout?: "rows" | "columns";
}) {
  const visible = items.filter(([, value]) => value != null && value !== false && value !== "");
  if (!visible.length) return null;
  return <dl className={"record-facts record-" + layout}>
    {visible.map(([title, value]) => <div key={title}><dt>{title}</dt><dd>{value}</dd></div>)}
  </dl>;
}

export function RecordStatus({ title, children, message }: {
  title: string;
  children: ReactNode;
  message?: string | null;
}) {
  return <div className="record-status" role="status">
    <strong>{title}</strong><span className="status-chip">{children}</span>
    {message && <p>{message}</p>}
  </div>;
}
