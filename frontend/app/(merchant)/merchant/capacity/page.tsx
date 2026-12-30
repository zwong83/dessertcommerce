import "./capacity.css";
import { CapacityCalendar } from "@/ui/capacity-calendar";
import { capacityMonth, type CalendarQuery } from "@/ui/capacity-month";
import { readBackend } from "@/server/http/backend-client";
import { requirePageSession } from "@/server/http/page-session";
import { MerchantCapacity } from "@/ui/merchant-capacity";
import { mytDate, type ReadResult } from "@/ui/standard-model";

export default async function CapacityPage({ searchParams }: { searchParams: Promise<CalendarQuery> }) {
  const { accountId, role, csrfToken } = await requirePageSession("ADMIN");
  const today = mytDate(new Date());
  const { from, to, selected } = capacityMonth(today, await searchParams);
  const [calendar, policy, products] = await Promise.all([
    readBackend<ReadResult<"getCapacityCalendar">>("admin/capacity-calendar", new URLSearchParams({ from, to }).toString()),
    readBackend<ReadResult<"getOperatingPolicy">>("admin/operating-policy"),
    readBackend<ReadResult<"listMerchantProducts">>("admin/products", "limit=100"),
  ]);

  return (
    <main className="wide-page capacity-page">
      <header className="page-heading"><div><p className="eyebrow">Planning</p><h1>Production calendar</h1>
        <p>Choose a month, then select a day to review bookings and set production limits.</p>
      </div></header>
      <CapacityCalendar calendar={calendar} from={from} to={to} selected={selected} today={today} />
      <MerchantCapacity key={accountId} date={selected} day={calendar.days.find(day => day.date === selected)}
        policy={policy} products={products} session={{ accountId, role, csrfToken }} />
    </main>
  );
}
