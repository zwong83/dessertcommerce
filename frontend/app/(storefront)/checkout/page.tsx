import "./checkout.css";
import { Icon } from "@/ui/icons";
import Link from "next/link";
import { readBackend, type BackendRead } from "@/server/http/backend-client";
import { requirePageSession } from "@/server/http/page-session";
import { Checkout } from "@/ui/checkout";

export default async function CheckoutPage() {
  const session = await requirePageSession("CUSTOMER");
  const cart = await readBackend<BackendRead<"getCart">>("cart");
  return <main className="checkout-page">
    <header className="checkout-heading">
      <h1>Checkout</h1>
      <Link href="/cart" prefetch={false}><Icon name="arrow" size={16} /> Back to cart</Link>
    </header>
    <Checkout key={session.accountId} accountId={session.accountId} cart={cart} csrfToken={session.csrfToken} />
  </main>;
}
