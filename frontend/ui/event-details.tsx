import { RecordFacts, RecordStatus } from "./record-facts";
import { Icon } from "./icons";
import { invoicesEnabled } from "../features";
import { Time } from "./order-details";
import { eventStatuses, extraChargeTypes, type EventBooking, type EventSchedule } from "./event-model";
import { label, money } from "./standard-model";

export function EventScheduleDetails({ schedule }: { schedule: EventSchedule }) {
  return <ul className="item-list event-schedule-list">
    <li><span>Setup ready</span> <Time at={schedule.setupReadyAt} /></li>
    <li><span>Start</span> <Time at={schedule.eventStartAt} /></li>
    <li><span>Expected end</span> <Time at={schedule.eventEndAt} /></li>
    <li><span>Teardown</span> <Time at={schedule.teardownAt} /></li>
  </ul>;
}

export function CateringMenuDetails({ request }: { request: EventBooking["request"] }) {
  const items = request.catalogueItems ?? [];
  if (!items.length) return null;
  const estimate = items.reduce((sum, item) => sum + item.quantity * item.unitMinor, 0);
  return <section className="event-panel">
    <h2>Requested catering menu</h2>
    <ul className="item-list">{items.map(item => <li key={item.productId}>
      <strong>{item.name}</strong>
      <RecordFacts items={[["Quantity", item.quantity], ["Unit price", money(item.unitMinor)], ["Item total", money(item.quantity * item.unitMinor)]]} />
    </li>)}</ul>
    <p><strong>Product estimate at request: {money(estimate)}</strong></p>
    <p className="event-muted">These are the products and prices saved with your request. The merchant’s quote confirms the final menu, services and total.</p>
  </section>;
}

export function EventOverview({ event }: { event: EventBooking }) {
  const { request } = event;
  return <div className="event-overview">
    {event.effectiveSchedule && <section className="event-panel event-confirmed-panel">
      <div className="event-panel-heading"><Icon name="calendar" /><h2>{event.status === "CANCELLED" ? "Previously confirmed schedule" : "Confirmed schedule"}</h2></div>
      <EventScheduleDetails schedule={event.effectiveSchedule} />
    </section>}
    {event.alternativeSchedule && <section className="event-panel">
      <div className="event-panel-heading"><Icon name="calendar" /><h2>Suggested alternate schedule</h2></div>
      <p className="event-muted">These times are for discussion. Check the quote or confirmed schedule for commitments.</p>
      <EventScheduleDetails schedule={event.alternativeSchedule} />
    </section>}
    <div className="event-overview-grid">
      <section className="event-panel">
        <div className="event-panel-heading"><span className="event-section-number" aria-hidden="true">01</span><h2>Original request</h2></div>
        <dl className="event-info-grid">
          <div><dt>Occasion</dt><dd>{request.occasion}</dd></div>
          <div><dt>Guests</dt><dd>{request.guestCount.toLocaleString("en-MY")}</dd></div>
          <div><dt>Estimated budget</dt><dd>{money(request.budgetMinor)}</dd></div>
          <div><dt>Theme</dt><dd>{request.theme === "None" ? "No preference" : request.theme}</dd></div>
        </dl>
        <h3 className="event-subheading">Requested schedule</h3>
        <ul className="item-list event-schedule-list">
          <li><span>Requested setup ready</span><Time at={request.setupReadyAt} /></li>
          <li><span>Requested start</span><Time at={request.startAt} /></li>
          <li><span>Requested end</span><Time at={request.expectedEndAt} /></li>
        </ul>
        <h3 className="event-subheading">Special requirements</h3>
        <p className="event-preserve-text">{request.specialRequirements === "None" ? "None specified" : request.specialRequirements}</p>
      </section>
      <section className="event-panel">
        <div className="event-panel-heading"><span className="event-section-number" aria-hidden="true">02</span><h2>Venue & contact</h2></div>
        <dl className="event-info-stack">
          <div><dt>Venue address</dt><dd>{[request.venue.line1, request.venue.line2, request.venue.city, request.venue.postcode, request.venue.region].filter(Boolean).join(", ")}</dd></div>
          {request.venue.note && <div><dt>Venue access</dt><dd>{request.venue.note}</dd></div>}
          <div><dt>Contact name</dt><dd>{request.contactName}</dd></div>
          <div><dt>Phone number</dt><dd>{request.phone}</dd></div>
          {request.notificationEmail && <div><dt>Email for updates</dt><dd>{request.notificationEmail}</dd></div>}
        </dl>
      </section>
    </div>
    <CateringMenuDetails request={request} />
    {(event.actualSetupAt || event.actualEndAt || event.actualTeardownAt) && <section className="event-panel">
      <div className="event-panel-heading"><Icon name="check" /><h2>Service milestones</h2></div>
      <ul className="item-list event-schedule-list">
        {event.actualSetupAt && <li><span>Actual setup</span><Time at={event.actualSetupAt} /></li>}
        {event.actualEndAt && <li><span>Actual end</span><Time at={event.actualEndAt} /></li>}
        {event.actualTeardownAt && <li><span>Actual teardown</span><Time at={event.actualTeardownAt} /></li>}
      </ul>
    </section>}
  </div>;
}

export function EventDetails({ event }: { event: EventBooking }) {
  return <>
    <RecordStatus title="Event status" message={event.safeOutcome}>{eventStatuses[event.status]}</RecordStatus>
    <EventOverview event={event} />
  </>;
}

export function QuoteDetails({ quote }: { quote: NonNullable<EventBooking["quote"]> }) {
  return <section className="surface event-quote">
    <h2>Event quote {quote.version}</h2>
    {invoicesEnabled && quote.invoiceLines && <ul className="item-list" aria-label="Quoted invoice lines">
      {quote.invoiceLines.map((line, index) => <li key={index}>
        {line.description} · {line.quantity} × {money(line.unitPriceMinor)} · {money(line.amountMinor)}
      </li>)}
    </ul>}
    <RecordFacts items={[["Quote status", label(quote.status)], ["Issued", <Time at={quote.issuedAt} />]]} />
    <h3>Offered schedule</h3>
    <EventScheduleDetails schedule={quote.schedule} />
    <h3>Package and service</h3>
    <RecordFacts layout="rows" items={[["Package", quote.packageSummary], ["Service", quote.serviceSummary]]} />
    {quote.equipment.length > 0 && <><h3>Equipment included</h3>
      <ul className="item-list">{quote.equipment.map(item => <li key={item.id}>{item.quantity} × {item.name}</li>)}</ul></>}
    <h3>Price and quoted deadlines</h3>
    <RecordFacts items={[
      ["Quote total", money(quote.totalMinor)],
      ["Delivery included in total", quote.deliveryFeeMinor !== undefined && money(quote.deliveryFeeMinor)],
      ["Deposit", money(quote.depositMinor)],
      ["Original balance", money(quote.balanceMinor)],
    ]} />
    <RecordFacts layout="rows" items={[
      ["Accept and submit deposit proof before", <Time at={quote.depositDueAt} />],
      ["Quoted balance due", <Time at={quote.balanceDueAt} />],
      ["Quoted balance grace ends", <Time at={quote.balanceGraceEndsAt} />],
    ]} />
    <h3>Extra-charge terms</h3>
    <p style={{ whiteSpace: "pre-wrap" }}>{quote.extraChargeTerms}</p>
    <h3>Published terms {quote.termsVersion}</h3>
    <p style={{ whiteSpace: "pre-wrap" }}>{quote.termsText}</p>
  </section>;
}

export function ExtraInvoiceLines({ invoice }: { invoice: EventBooking["extraInvoices"][number] }) {
  return <ul className="item-list">{invoice.lines.map((line, index) =>
    <li key={index}><strong>{line.item}</strong><RecordFacts items={[["Amount", money(line.amountMinor)], ["Charge type", line.kind && extraChargeTypes[line.kind]], ["Reason", line.reason]]} /></li>,
  )}</ul>;
}
