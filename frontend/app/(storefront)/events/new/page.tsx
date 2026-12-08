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
    <nav aria-label="Breadcrumb" className="event-request-breadcrumb"><Link href="/events">Your events</Link><Icon name="chevronRight" size={14} /><span>New request</span></nav>
    <header className="event-request-header">
      <p className="eyebrow"><Icon name="spark" size={16} /> MADE FOR YOUR OCCASION</p>
      <h1>Plan your catering</h1>
      <p>From dessert tables to food for a gathering, build your menu and tell us about your occasion. We’ll review your plans and prepare a quote.</p>
    </header>
    <EventBookingCaution />
    <EventRequestForm key={accountId} session={{ accountId, role, csrfToken }} minimumDate={earliestRequestDate(new Date())} />
  </main>;
}
