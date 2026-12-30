import type { AdminOrder, Charge, Order } from "./standard-model";
import { fulfilmentNames, label, localTime, money, orderStatuses } from "./standard-model";
import { productLabel } from "./product-label";
import { RecordFacts, RecordStatus } from "./record-facts";
import { Icon } from "./icons";

export function Time({ at }: { at: string }) {
  return <time dateTime={at}>{localTime(at)}</time>;
}

export function OrderDetails({ order, contactPhone }: { order: Order | AdminOrder; contactPhone: string }) {
  const address = order.address;
  const merchant = "recentHistory" in order;
  const statusMessage = merchant
    ? order.allowedActions.includes("ACCEPT_CASH") ? "Review the pickup details, then accept or decline the order below." : null
    : order.safeOutcome;
  const closed = ["REJECTED", "CANCELLED", "EXPIRED", "NO_SHOW", "COMPLETED"].includes(order.status);
  return <>
    <RecordStatus title="Order status" message={statusMessage}>{orderStatuses[order.status]}</RecordStatus>
    <div className="order-overview">
      <section className="surface" aria-label="Handoff and tracking">
        <h2><Icon name="calendar" /> Handoff and tracking</h2>
        <RecordFacts layout="rows" items={[
          ["Handoff method", fulfilmentNames[order.fulfilment]],
          ["Payment method", order.paymentMethod === "CASH" ? "Cash at pickup" : order.paymentMethod === "DUITNOW" ? "DuitNow" : "Pending"],
          ["Pickup point", order.pickupDisplay],
          ["Delivery address", address && [address.line1, address.city, address.postcode, address.region].filter(Boolean).join(", ")],
          ["Delivery notes", address?.note],
          ["Requested handoff", <Time at={order.requestedHandoffAt} />],
          ["Promised handoff", order.promisedHandoffAt ? <Time at={order.promisedHandoffAt} /> : closed ? "Not confirmed" : "Pending confirmation"],
          ["Ready at", order.readyAt && <Time at={order.readyAt} />],
          ["Driver arrived at", order.driverArrivedAt && <Time at={order.driverArrivedAt} />],
          [order.fulfilment === "PICKUP" ? "Collected at" : "Handed off at", order.handoffAt && <Time at={order.handoffAt} />],
        ]} />
        {order.fulfilment === "CUSTOMER_LALAMOVE" && <p>{merchant ? "The customer pays" : "You pay"} Lalamove directly. The external delivery fee is separate from the order total.</p>}
        <h3>Contact details</h3>
        <RecordFacts layout="rows" items={[
          ["Contact name", order.contactName], ["Phone number", contactPhone], ["Email for updates", order.notificationEmail],
        ]} />
      </section>
      <section className="surface" aria-label="Captured order details">
        <h2><Icon name="bag" /> Items and totals</h2>
        <ul className="order-products">
          {order.items.map(item => <li key={item.variantId}>
            <h3>{productLabel(item.product, item.variant, item.flavour)}</h3>
            <RecordFacts items={[
              ["Quantity", item.quantity], ["Unit price", money(item.unitMinor)], ["Item total", money(item.quantity * item.unitMinor)],
            ]} />
          </li>)}
        </ul>
        <RecordFacts layout="rows" items={[
          ["Subtotal", money(order.subtotalMinor)],
          ["Delivery fee", order.feeMinor !== null && money(order.feeMinor)],
          ["Agreed total", order.totalMinor !== null ? <strong>{money(order.totalMinor)}</strong> : closed ? "Not agreed" : "Pending agreement"],
        ]} />
        {order.totalMinor === null && !closed && <p>Delivery fee and total are pending agreement.</p>}
        <details><summary>Order terms</summary><p>{order.termsText}</p></details>
      </section>
    </div>
  </>;
}

export function PaymentAmounts({ charge }: { charge: Pick<Charge, "expectedMinor" | "paidMinor" | "refundedMinor" | "requiredRefundMinor"> }) {
  return <RecordFacts items={[
    ["Expected payment", money(charge.expectedMinor)],
    ["Verified payment", money(charge.paidMinor)],
    ["Refunded", money(charge.refundedMinor)],
    ["Refund still owed", charge.requiredRefundMinor > 0 && money(charge.requiredRefundMinor)],
  ]} />;
}

export function ChargeDetails({ charge }: { charge: Charge }) {
  return <>
    <RecordStatus title="Payment status">{label(charge.state)}</RecordStatus>
    <PaymentAmounts charge={charge} />
    {charge.topUp ? (
      <div>
        <p><strong>Top-up {money(charge.topUp.outstandingMinor)}</strong></p>
        <RecordFacts items={[["Top-up proof deadline", <Time at={charge.topUp.dueAt} />]]} />
        {charge.topUp.status === "UNDER_REVIEW" && <p role="status">Top-up proof is under review. Timely proof keeps the production hold during review.</p>}
      </div>
    ) : (
      <>
        {charge.dueAt && <RecordFacts items={[["Original proof deadline", <Time at={charge.dueAt} />]]} />}
        {charge.reviewStatus === "UNDER_REVIEW" && <p role="status">Proof is under review. The merchant will verify the funds separately.</p>}
      </>
    )}
  </>;
}
