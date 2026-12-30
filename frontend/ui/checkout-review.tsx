import Link from "next/link";
import type { FormEvent } from "react";
import type { components } from "../contracts/standard-v1";
import { Icon } from "./icons";
import { productLabel } from "./product-label";

type Review = components["schemas"]["CheckoutReview"];
type Props = {
  data: Review;
  referral?: string;
  busy: boolean;
  expired: boolean;
  onEdit: (time?: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

const currency = new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" });
const money = (minor: number) => currency.format(minor / 100);
const day = new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeZone: "Asia/Kuala_Lumpur" });
const clock = new Intl.DateTimeFormat("en-MY", { timeStyle: "short", timeZone: "Asia/Kuala_Lumpur" });
const methods = {
  PICKUP: "Self pickup",
  MERCHANT_LALAMOVE: "Lalamove arranged by shop",
  CUSTOMER_LALAMOVE: "Lalamove arranged by you",
};

function Availability({ data, onEdit, busy, expired }: Pick<Props, "data" | "onEdit" | "busy" | "expired">) {
  const products = data.lineIssues.map(issue => data.items.find(item => item.variantId === issue.variantId)?.product);
  const times = data.alternatives.map(time => new Date(Math.ceil(Date.parse(time) / 60000) * 60000));
  const suggestions = times.map(time => <button type="button" key={time.toISOString()} className="button-secondary"
    disabled={busy} onClick={() => onEdit(time.toISOString())}>{day.format(time)} · {clock.format(time)} MYT</button>);
  return <section className="checkout-alert" role="alert" id="checkout-blocked">
    <Icon name="warning" />
    <div>
      {expired ? <>
        <h2>Review expired</h2>
        <p>Check your details again to refresh prices and availability.</p>
        <button disabled={busy} onClick={() => onEdit()}>Review details</button>
      </> : products.length ? <>
        <h2>Some items are unavailable</h2>
        <p>Remove {products.join(", ") || "unavailable items"} from your cart before checking out.</p>
        <Link className="button" href="/cart" prefetch={false}>Edit cart</Link>
      </> : <>
        <h2>This time is unavailable</h2>
        <p>The shop can’t take this order at the time you chose. {times.length
          ? "Pick a suggested time or edit your details, then review again."
          : "No other times were found in the next 30 days. Contact the shop or try another date."}</p>
        <div className="checkout-options">
          {suggestions.slice(0, 3)}
          <button type="button" disabled={busy} onClick={() => onEdit()}>Change date or time</button>
        </div>
        {suggestions.length > 3 && <details>
          <summary>More available times ({suggestions.length - 3})</summary>
          <div className="checkout-options">{suggestions.slice(3)}</div>
        </details>}
      </>}
    </div>
  </section>;
}

export function CheckoutReview({ data, referral, busy, expired, onEdit, onSubmit }: Props) {
  const time = new Date(data.requestedHandoffAt);
  const address = data.address;
  const available = !expired && data.eligible && data.paymentMethods.length > 0;
  return <>
    {!available && <Availability data={data} onEdit={onEdit} busy={busy} expired={expired} />}
    <div className="checkout-grid">
      <div className="checkout-column">
        <section className="surface checkout-panel">
          <div className="checkout-title">
            <h2><Icon name="calendar" /> {data.fulfilment === "PICKUP" ? "Pickup" : "Delivery"} details</h2>
            <button className="button-quiet" type="button" disabled={busy} onClick={() => onEdit()}><Icon name="edit" size={15} /> Edit</button>
          </div>
          <dl className="checkout-data">
            <div><dt>Method</dt><dd>{methods[data.fulfilment]}</dd></div>
            <div><dt>Date</dt><dd>{day.format(time)}</dd></div>
            <div><dt>Time</dt><dd>{clock.format(time)} MYT</dd></div>
            {data.pickupDisplay && <div><dt>Pickup point</dt><dd>{data.pickupDisplay}</dd></div>}
            {address && <div><dt>Address</dt><dd>{[address.line1, address.line2, address.city, address.postcode, address.region].filter(Boolean).join(", ")}</dd></div>}
            {address?.note && <div><dt>Delivery note</dt><dd>{address.note}</dd></div>}
          </dl>
          <p className="checkout-note">{data.instructions}</p>
        </section>
        <section className="surface checkout-panel">
          <h2><Icon name="user" /> Contact details</h2>
          <dl className="checkout-data">
            <div><dt>Name</dt><dd>{data.contactName}</dd></div>
            <div><dt>Phone</dt><dd>{data.phone}</dd></div>
            {data.notificationEmail && <div><dt>Email</dt><dd>{data.notificationEmail}</dd></div>}
            <div><dt>Referral</dt><dd>{referral || "None"}</dd></div>
          </dl>
        </section>
      </div>
      <form className="surface checkout-panel checkout-bill" onSubmit={onSubmit}>
        <h2><Icon name="bag" /> Order summary</h2>
        <ul aria-label="Order items">
          {data.items.map(item => <li key={item.variantId}>
            <span>{productLabel(item.product, item.variant, item.flavour)}<small>{item.quantity} × {money(item.unitMinor)}</small></span>
            <strong>{money(item.unitMinor * item.quantity)}</strong>
          </li>)}
        </ul>
        <dl className="checkout-data">
          <div><dt>Subtotal</dt><dd>{money(data.subtotalMinor)}</dd></div>
          <div><dt>Delivery fee</dt><dd>{data.feeMinor === null ? "Awaiting shop quote"
            : data.fulfilment === "CUSTOMER_LALAMOVE" ? "Paid separately" : money(data.feeMinor)}</dd></div>
          <div className="checkout-total"><dt>Total</dt><dd>{data.totalMinor === null ? "Pending fee" : money(data.totalMinor)}</dd></div>
        </dl>
        {available && <>
          <fieldset>
            <legend>Payment method</legend>
            <div className="checkout-options">
              {data.paymentMethods.map((method, index) => <label key={method}>
                <input type="radio" name="payment" required value={method} defaultChecked={index === 0} />
                {method === "CASH" ? "Cash at pickup" : "DuitNow"}
              </label>)}
            </div>
          </fieldset>
          <div>
            <h3>Order terms</h3>
            <p className="checkout-terms">{data.termsText}</p>
            <label className="checkout-agree"><input type="checkbox" required /> I agree to the order terms.</label>
          </div>
        </>}
        {!available && <p className="checkout-note">{expired ? "Refresh your review" : data.lineIssues.length ? "Update your cart" : "Choose an available time"} to submit your order.</p>}
        <button type="submit" disabled={busy || !available} aria-describedby={available ? undefined : "checkout-blocked"}>
          {busy && available ? "Submitting…" : "Submit order"} <Icon name="arrow" size={18} />
        </button>
      </form>
    </div>
  </>;
}
