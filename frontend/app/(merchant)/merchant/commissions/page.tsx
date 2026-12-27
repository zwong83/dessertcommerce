import { SalesReportPage, type ReportPageProps } from "@/ui/sales-report-page";

export default function TeamCommissionPage(props: ReportPageProps) {
  return <SalesReportPage {...props} admin={true} />;
}
