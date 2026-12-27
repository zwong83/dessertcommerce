import { readBackend, readSessionProbe, type BackendRead } from "@/server/http/backend-client";
import { ApiProblem } from "@/server/http/problem";
import type { CustomerAccount } from "@/ui/customer-profile";
import { SalesInvitation } from "@/ui/sales-invitation";

export default async function JoinSalesPage() {
  let session: BackendRead<"getSession"> | null = null;
  try {
    session = await readSessionProbe<BackendRead<"getSession">>("session");
  } catch (error) {
    if (!(error instanceof ApiProblem) || error.status !== 401) throw error;
  }
  const customer = session?.role === "CUSTOMER" ? await readBackend<CustomerAccount>("auth/customer/account") : null;
  const name = customer?.username ? "@" + customer.username : customer?.displayName;
  return <main>
    <section className="surface">
      <p className="eyebrow">Private invitation</p>
      <h1>Join the sales team</h1>
      {session?.role === "ADMIN"
        ? <p>Open your invitation in a separate browser and sign in with your personal account.</p>
        : <SalesInvitation csrfToken={session?.csrfToken} name={name ?? "your signed-in account"} />}
    </section>
  </main>;
}
