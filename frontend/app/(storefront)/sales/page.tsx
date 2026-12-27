import { SalesReportPage, type ReportPageProps } from "@/ui/sales-report-page";

export default function PersonalCommissionPage(props: ReportPageProps) {
  return <SalesReportPage {...props} admin={false} />;
}
