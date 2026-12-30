import { mytFormValue, type CateringSelection, type EventInput } from "./event-model";
import { Icon } from "./icons";
import { money } from "./standard-model";

function time(instant: string) {
  return mytFormValue(instant).slice(11);
}

export function EventRequestReview({ request, selections }: {
  request: EventInput<"submitEventRequest">;
  selections: readonly CateringSelection[];
}) {
  const { venue } = request;
  const date = new Intl.DateTimeFormat("en-MY", { dateStyle: "long", timeZone: "Asia/Kuala_Lumpur" }).format(new Date(request.startAt));
  const estimate = selections.reduce((sum, { product, quantity }) => sum + Number(quantity) * (product.unitMinor ?? 0), 0);
  return <section className="event-request-card event-request-review" aria-labelledby="review-title">
    <header className="event-request-card-heading">
      <span className="event-request-number"><Icon name="list" /></span>
      <div><h2 id="review-title">Review your request</h2><p>Select a completed step above to make changes.</p></div>
    </header>
    <h3>Menu</h3>
    {selections.length ? <dl>
      {selections.map(({ product, quantity }) => <div key={product.id}>
        <dt>{product.name} × {Number(quantity)}</dt><dd>{money(Number(quantity) * (product.unitMinor ?? 0))}</dd>
      </div>)}
      <div><dt>Estimated product total</dt><dd><strong>{money(estimate)}</strong></dd></div>
    </dl> : <p>Custom menu requested</p>}
    <h3>Event</h3>
    <dl>
      <div><dt>Occasion</dt><dd>{request.occasion}</dd></div>
      <div><dt>Date</dt><dd>{date}</dd></div>
      <div><dt>Setup ready by</dt><dd>{time(request.setupReadyAt)} MYT</dd></div>
      <div><dt>Event time</dt><dd>{time(request.startAt)} – {time(request.expectedEndAt)} MYT</dd></div>
      <div><dt>Guests</dt><dd>{request.guestCount}</dd></div>
      <div><dt>Budget</dt><dd>{money(request.budgetMinor)}</dd></div>
      {request.theme !== "None" && <div><dt>Theme</dt><dd>{request.theme}</dd></div>}
      {request.specialRequirements !== "None" && <div><dt>Special requirements</dt><dd>{request.specialRequirements}</dd></div>}
    </dl>
    <h3>Venue</h3>
    <dl>
      <div><dt>Address</dt><dd>{[venue.line1, venue.line2, venue.postcode, venue.city, venue.region].filter(Boolean).join(", ")}</dd></div>
      {venue.note && <div><dt>Access notes</dt><dd>{venue.note}</dd></div>}
    </dl>
    <h3>Contact</h3>
    <dl>
      <div><dt>Name</dt><dd>{request.contactName}</dd></div>
      <div><dt>Phone</dt><dd>{request.phone}</dd></div>
      {request.notificationEmail && <div><dt>Email</dt><dd>{request.notificationEmail}</dd></div>}
      <div><dt>Referral code</dt><dd>{request.referralCode || "None"}</dd></div>
    </dl>
    <p className="event-request-date-note"><Icon name="inbox" />We’ll check availability and confirm pricing in your quote. No payment is due now.</p>
  </section>;
}
