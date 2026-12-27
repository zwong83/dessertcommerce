import Link from "next/link";
import type { components } from "@/contracts/commissions-v1";
import { readBackend } from "@/server/http/backend-client";
import { requirePageSession } from "@/server/http/page-session";
import { ChangePassword } from "@/ui/account-password";
import { ProfileAvatar } from "@/ui/customer-profile";
import { Icon } from "@/ui/icons";
import { Logout } from "@/ui/logout";

export default async function SalesProfilePage({ searchParams }: { searchParams: Promise<{ section?: string }> }) {
  const session = await requirePageSession("SALESPERSON");
  const profile = await readBackend<components["schemas"]["SalesAccount"]>("auth/sales/account");
  const security = (await searchParams).section === "security";
  return <main className="account-page">
    <h1>My sales account</h1>
    <section className="surface account-identity" aria-label="Salesperson profile">
      <ProfileAvatar name={profile.displayName} />
      <h2>{profile.displayName}</h2>
      <p className="account-username">@{profile.username}</p>
    </section>
    <div className="account-layout">
      <aside className="account-sidebar">
        <nav className="account-nav" aria-label="Sales account">
          <Link href="/sales/profile" aria-current={!security ? "page" : undefined}>
            <Icon name="user" size={18} />Profile info
          </Link>
          <Link href="/sales/profile?section=security" aria-current={security ? "page" : undefined}>
            <Icon name="lock" size={18} />Password and security
          </Link>
        </nav>
        <Logout csrfToken={session.csrfToken} login="/sales/login" />
      </aside>
      <section className="surface account-panel">
        <h2>{security ? "Password and security" : "Profile info"}</h2>
        {security ? <ChangePassword account="sales" csrfToken={session.csrfToken} />
          : <div className="account-overview">
              <dl>
                <div><dt>Role</dt><dd>Salesperson</dd></div>
                <div><dt>Phone number</dt><dd>{profile.phone}</dd></div>
                <div><dt>Email</dt><dd>{profile.email ?? "Not set"}</dd></div>
              </dl>
            </div>}
      </section>
    </div>
  </main>;
}
