import Link from "next/link";
import { notFound } from "next/navigation";
import { readBackend } from "@/server/http/backend-client";
import { requirePageSession } from "@/server/http/page-session";
import { ApiProblem } from "@/server/http/problem";
import { CommissionDashboard } from "./commission-dashboard";
import type { CommissionReport } from "./commission-model";
import type { GrowthQuery, GrowthReport } from "./sales-growth-model";
import type { SalesView } from "./sales-workspace";
import "./commission-dashboard.css";
import "./sales-growth-charts.css";
import "./sales-workspace.css";

export type ReportPageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function SalesReportPage({ searchParams, admin }: ReportPageProps & { admin: boolean }) {
  const session = admin ? await requirePageSession("ADMIN") : await requirePageSession("CUSTOMER", "/sales");
  const { month, view = month ? "commission" : "overview", interval = "month",
    comparison = admin || interval === "custom" || interval === "year" ? "previous" : "adjacent", from, to } = await searchParams;
  if (month !== undefined && (typeof month !== "string" || !/^20\d\d-(0[1-9]|1[0-2])$/.test(month))) notFound();
  if (typeof view !== "string" || !["commission", "overview", "team", "performance", "targets"].includes(view)
    || (!admin && view === "team") || typeof interval !== "string" || typeof comparison !== "string") notFound();
  const filters = new URLSearchParams({ interval, comparison });
  if (interval === "custom") {
    if (typeof from !== "string" || typeof to !== "string") notFound();
    filters.set("from", from);
    filters.set("to", to);
  }
  const path = admin ? "admin/commissions" : "commissions";
  let report: CommissionReport;
  let data: GrowthReport;
  try {
    [report, data] = await Promise.all([
      readBackend<CommissionReport>(path, view === "commission" && month ? "month=" + month : ""),
      readBackend<GrowthReport>(path + "/growth", filters.toString()),
    ]);
  } catch (error) {
    if (error instanceof ApiProblem && error.status === 422) {
      return <main><section className="surface">
        <h1>Check your sales filters</h1>
        <p>Choose a supported comparison or a date range of up to 366 days.</p>
        <Link href={admin ? "/merchant/commissions" : "/sales"}>Reset filters</Link>
      </section></main>;
    }
    if (admin || !(error instanceof ApiProblem) || error.status !== 403) throw error;
    return <main><section className="surface">
      <h1>Sales access required</h1>
      <p>Open your private invitation or ask the merchant to check your sales access.</p>
      <Link href="/profile">Back to your profile</Link>
    </section></main>;
  }
  return <main className="wide-page">
    <CommissionDashboard key={session.accountId} initial={report} data={data} admin={admin} csrfToken={session.csrfToken}
      view={view as SalesView} query={Object.fromEntries(filters) as GrowthQuery} />
  </main>;
}
