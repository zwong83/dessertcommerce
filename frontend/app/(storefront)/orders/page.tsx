import { RecordFacts } from "@/ui/record-facts";
import Link from "next/link";
import { readBackend } from "@/server/http/backend-client";
import { requirePageSession } from "@/server/http/page-session";
import { Time } from "@/ui/order-details";
import { boundedQuery, customerNextStep, money, orderStatuses, type ReadResult } from "@/ui/standard-model";

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ cursor?: string }> }) {
  await requirePageSession("CUSTOMER");
  const query = boundedQuery(await searchParams);
  const page = await readBackend<ReadResult<"listOwnOrders">>("orders", query.toString());
  return (
    <main>
      <header className="page-heading"><div><p className="eyebrow">Order history</p><h1>Your orders</h1><p>Track payment, preparation and handoff for each order.</p></div></header>
      {!page.items.length && <div className="empty-state"><h2>No orders to show</h2><p>When you place an order, it’ll appear here.</p><Link className="button" href="/shop">Browse desserts</Link></div>}
      <ul className="item-list order-history">
        {page.items.map(order => <li key={order.id}>
          <div className="order-history-heading">
            <h2><span>Order number</span> {order.number}</h2>
            <Link className="button button-secondary" href={"/orders/" + encodeURIComponent(order.id)} prefetch={false}
              aria-label={"View order " + order.number}>View order</Link>
          </div>
          <RecordFacts items={[
            ["Order status", <span className="status-chip">{orderStatuses[order.status]}</span>],
            [order.promisedHandoffAt ? "Promised handoff" : "Requested handoff", <Time at={order.promisedHandoffAt ?? order.requestedHandoffAt} />],
            ["Order total", order.totalMinor !== null ? money(order.totalMinor) : "Pending agreement"],
          ]} />
          <p><strong>Next step</strong> {customerNextStep(order)}</p>
        </li>)}
      </ul>
      {query.has("cursor") && <p><Link href="/orders">Back to newest orders</Link></p>}
      {page.nextCursor && <p><Link href={"/orders?" + new URLSearchParams({ cursor: page.nextCursor })}>Next orders page</Link></p>}
    </main>
  );
}
