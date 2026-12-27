import { redirect } from "next/navigation";
import { pageSession } from "@/server/http/page-session";
import { Icon, type IconName } from "./icons";
import { SalesAccessForm } from "./sales-access-form";
import { SalesInvitation } from "./sales-invitation";
import { SessionEndedNotice } from "./session-ended-notice";

const benefits: { icon: IconName; title: string; detail: string }[] = [
  { icon: "spark", title: "Your referral link", detail: "Share your personal link or code with customers." },
  { icon: "chart", title: "Sales and growth", detail: "Track your sales and see how close you are to your target." },
  { icon: "percent", title: "Monthly commission", detail: "Check your rate, statements and payment history." },
];

const profiles = {
  ADMIN: { name: "merchant", path: "/merchant/profile" },
  CUSTOMER: { name: "customer", path: "/profile" },
  SALESPERSON: { name: "salesperson", path: "/sales/profile" },
};

function CurrentAccount({ role, invitation }: { role: keyof typeof profiles; invitation: boolean }) {
  const profile = profiles[role];
  return <div className="sales-invite-state">
    <span className="tile-icon"><Icon name="user" size={24} /></span>
    <h1>You’re already signed in</h1>
    <p>Log out of your {profile.name} account from your profile, then {invitation
      ? "reopen the private invitation to set up your salesperson account."
      : "return to salesperson sign-in."}</p>
    <a className="button" href={profile.path}>Go to my profile<Icon name="arrow" size={18} /></a>
    {role === "SALESPERSON" && <a href="/sales">Open my dashboard</a>}
  </div>;
}

export async function SalesAccessPage({ invitation = false }: { invitation?: boolean }) {
  const { session } = await pageSession();
  if (!invitation && session?.role === "SALESPERSON") redirect("/sales");
  const current = session && <CurrentAccount role={session.role} invitation={invitation} />;
  return <main className="sales-invite-page">
    {!invitation && <SessionEndedNotice sales />}
    <div className="sales-invite-layout">
      <div className="sales-invite-intro">
        <span className="sales-invite-badge"><Icon name="lock" size={14} />{invitation ? "Private invitation" : "Sales team"}</span>
        <div className="sales-invite-mark" aria-hidden="true"><Icon name="percent" size={36} /><span><Icon name="spark" size={19} /></span></div>
        <p className="sales-invite-title">{invitation ? "Join the sales team" : "Your sales dashboard"}</p>
      </div>
      <section className="sales-invite-panel" aria-label={invitation ? "Salesperson setup" : "Salesperson login"}>
        {invitation ? <SalesInvitation>{current}</SalesInvitation> : current ?? <SalesAccessForm />}
      </section>
      <ul className="sales-invite-benefits">
        {benefits.map(item => <li key={item.title}>
          <span className="sales-invite-benefit-icon"><Icon name={item.icon} size={21} /></span>
          <div><h2>{item.title}</h2><p>{item.detail}</p></div>
        </li>)}
      </ul>
    </div>
  </main>;
}
