import Link from "next/link";
import { requirePageSession } from "@/server/http/page-session";
import { Icon } from "@/ui/icons";
import { RecordFacts } from "@/ui/record-facts";
import { Logout } from "@/ui/logout";

export default async function MerchantProfilePage() {
  const session = await requirePageSession("ADMIN");
  return <main className="account-page">
    <h1>My account</h1>
    <div className="account-layout">
      <aside className="account-sidebar">
        <nav className="account-nav" aria-label="Account">
          <Link href="/merchant/profile" aria-current="page"><Icon name="user" size={18} />Profile info</Link>
        </nav>
        <Logout csrfToken={session.csrfToken} login="/merchant/login" />
      </aside>
      <section className="surface account-panel">
        <h2>Merchant profile</h2>
        <RecordFacts layout="rows" items={[["Shop", "Gather Dessert"], ["Role", "Merchant"]]} />
        <Link href="/merchant">Back to merchant workspace</Link>
      </section>
    </div>
  </main>;
}
