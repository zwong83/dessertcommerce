import Link from "next/link";
import { Icon } from "./icons";
import { Time } from "./order-details";
import { customerEventStep, eventStatuses, type EventBooking } from "./event-model";
export { EventOverview as CustomerEventOverview } from "./event-details";

export function EventBookingCaution() {
  return <aside className="event-booking-caution" aria-label="Important booking notice">
    <Icon name="warning" size={24} />
    <div><strong>Important: please allow at least 7 days</strong>
      <p>After <strong>10 pm MYT</strong>, the earliest eligible event date moves forward by one day. Check the earliest event date before making your plans.</p>
    </div>
  </aside>;
}

export function CustomerEventStatus({ event }: { event: EventBooking }) {
  return <span className="event-status-badge" data-status={event.status}>{eventStatuses[event.status]}</span>;
}

export function CustomerEventCard({ event }: { event: EventBooking }) {
  const start = event.effectiveSchedule?.eventStartAt ?? event.request.startAt;
  const day = new Intl.DateTimeFormat("en-MY", { day: "2-digit", timeZone: "Asia/Kuala_Lumpur" }).format(new Date(start));
  const month = new Intl.DateTimeFormat("en-MY", { month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" }).format(new Date(start));
  return <article className="customer-event-card">
    <div className="customer-event-date" aria-hidden="true"><strong>{day}</strong><span>{month}</span></div>
    <div className="customer-event-card-body">
      <div className="customer-event-card-title"><div><p className="event-reference">Event number {event.number}</p><h2><Link href={"/events/" + event.id} prefetch={false}>{event.request.occasion}</Link></h2></div><CustomerEventStatus event={event} /></div>
      <div className="customer-event-facts">
        <p><Icon name="calendar" size={17} /><span>{event.effectiveSchedule ? event.status === "CANCELLED" ? "Previously confirmed start" : "Confirmed start" : "Requested start"}<strong><Time at={start} /></strong></span></p>
        <p><Icon name="user" size={17} /><span>Guests<strong>{event.request.guestCount.toLocaleString("en-MY")}</strong></span></p>
        <p><Icon name="cake" size={17} /><span>Venue<strong>{event.request.venue.city}</strong></span></p>
      </div>
      <div className="customer-event-card-footer"><p>{customerEventStep(event)}</p><Link href={"/events/" + event.id} prefetch={false} className="button button-secondary" aria-label={`View event ${event.number}`}>View event<Icon name="arrow" size={16} /></Link></div>
    </div>
  </article>;
}
