import Link from "next/link";
import { requirePageSession } from "@/server/http/page-session";
import { EventRequestForm } from "@/ui/event-customer";
import { earliestRequestDate } from "@/ui/event-model";
import { Icon } from "@/ui/icons";
import { EventBookingCaution } from "@/ui/customer-event-view";
import "./event-request.css";
import "@/ui/catering-picker.css";

export default async function NewEventPage() {
  const { accountId, role, csrfToken } = await requirePageSession("CUSTOMER", "/events/new");
  return <main className="event-request-page">
    <header className="stage-heading">
      <h1>Plan your catering</h1>
      <Link href="/events" prefetch={false}><Icon name="arrow" size={16} /> Your events</Link>
    </header>
    <EventBookingCaution />
    <EventRequestForm key={accountId} session={{ accountId, role, csrfToken }} minimumDate={earliestRequestDate(new Date())} />
  </main>;
}
