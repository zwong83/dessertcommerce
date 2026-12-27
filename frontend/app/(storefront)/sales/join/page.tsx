import { readBackend, readSessionProbe, type BackendRead } from "@/server/http/backend-client";
import { ApiProblem } from "@/server/http/problem";
import type { CustomerAccount } from "@/ui/customer-profile";
import { SalesInvitation } from "@/ui/sales-invitation";
import { Icon, type IconName } from "@/ui/icons";

const benefits: { icon: IconName; title: string; detail: string }[] = [
  { icon: "spark", title: "Your own referral link", detail: "Share it with customers and keep track of the sales you bring in." },
  { icon: "chart", title: "A clear view of your sales", detail: "Follow your performance and see how your sales grow." },
  { icon: "percent", title: "Your monthly commission", detail: "View your commission rate and monthly statements in one place." },
];

function InvitationBenefits({ mobile = false }: { mobile?: boolean }) {
  return <ul className={"sales-invite-benefits " + (mobile ? "sales-invite-mobile-benefits" : "sales-invite-desktop-benefits")}>
    {benefits.map(item => <li key={item.title}>
      <span className="sales-invite-benefit-icon"><Icon name={item.icon} size={21} /></span>
      <div><h2>{item.title}</h2><p>{item.detail}</p></div>
    </li>)}
  </ul>;
}

export default async function JoinSalesPage() {
  let session: BackendRead<"getSession"> | null = null;
  try {
    session = await readSessionProbe<BackendRead<"getSession">>("session");
  } catch (error) {
    if (!(error instanceof ApiProblem) || error.status !== 401) throw error;
  }
  const customer = session?.role === "CUSTOMER" ? await readBackend<CustomerAccount>("auth/customer/account") : null;
  const name = customer?.username ? "@" + customer.username : customer?.displayName;
  return <main className="sales-invite-page">
    <a className="sales-invite-back" href="/"><Icon name="arrow" size={16} />Back to Gather Dessert</a>
    <div className="sales-invite-layout">
      <section className="sales-invite-intro" aria-labelledby="sales-invite-heading">
        <span className="sales-invite-badge"><Icon name="lock" size={14} />Private invitation</span>
        <div className="sales-invite-mark" aria-hidden="true"><Icon name="percent" size={36} /><span><Icon name="spark" size={19} /></span></div>
        <h1 id="sales-invite-heading">A sweet opportunity.<br />Join the sales team.</h1>
        <p className="sales-invite-lead">Turn the desserts you love into sales you can celebrate.</p>
        <InvitationBenefits />
      </section>
      <section className="sales-invite-panel" aria-label="Accept your sales invitation">
        <SalesInvitation csrfToken={session?.csrfToken} name={name ?? "your signed-in account"}
          merchant={session?.role === "ADMIN"} />
      </section>
      <InvitationBenefits mobile />
    </div>
  </main>;
}
