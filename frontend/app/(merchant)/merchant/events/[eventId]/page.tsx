import { RecordNav } from "@/ui/record-nav";
import "@/ui/event-overview.css";
import { notFound } from "next/navigation";
import { invoicesEnabled } from "@/features";
import { readBackend } from "@/server/http/backend-client";
import { requirePageSession } from "@/server/http/page-session";
import { ApiProblem } from "@/server/http/problem";
import { EventDetails } from "@/ui/event-details";
import { EventInvoiceDownloads } from "@/ui/event-invoices";
import type { EventInvoices } from "@/ui/invoice-model";
import { MerchantEventControls } from "@/ui/event-merchant";
import type { EventRead } from "@/ui/event-model";
import { uuid } from "@/ui/standard-model";

export default async function MerchantEventPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { accountId, role, csrfToken } = await requirePageSession("ADMIN");
  const { eventId } = await params;
  if (!uuid.test(eventId)) notFound();
  const event = await readBackend<EventRead<"getMerchantEvent">>("admin/events/" + eventId).catch(error => {
    if (error instanceof ApiProblem && error.status === 404) notFound();
    throw error;
  });
  const termsVersion = process.env.SWEETCOMMERCE_TERMS_VERSION?.trim();
  const invoices = invoicesEnabled ? await readBackend<EventInvoices>("admin/events/" + eventId + "/invoices") : null;
  return <main className="record-page event-record">
    <RecordNav back={{ href: "/merchant/work?kind=EVENT", label: "Back to catering requests" }}
        related={{ href: "/merchant/capacity", label: "Production calendar", icon: "calendar" }} />
    <h1>Catering details</h1>
    <p className="record-reference"><strong>Event number</strong> {event.number}</p>
    <EventDetails event={event} />
    {invoices && <EventInvoiceDownloads key={event.id} eventId={event.id} invoices={invoices} csrfToken={csrfToken} />}
    <MerchantEventControls key={accountId + ":" + event.id} event={event} session={{ accountId, role, csrfToken }}
      termsVersion={termsVersion && termsVersion.length <= 40 ? termsVersion : undefined} />
  </main>;
}
