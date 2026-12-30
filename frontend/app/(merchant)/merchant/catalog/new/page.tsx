import Link from "next/link";
import { requirePageSession } from "@/server/http/page-session";
import { Icon } from "@/ui/icons";
import { MerchantProductDraft } from "@/ui/merchant-product-wizard";

export default async function NewMerchantProductPage() {
  const { accountId, csrfToken } = await requirePageSession("ADMIN");
  return (
    <main className="wide-page product-draft-page">
      <header className="stage-heading">
        <h1>Add product</h1>
        <Link href="/merchant/catalog"><Icon name="arrow" size={16} /> Back to catalogue</Link>
      </header>
      <MerchantProductDraft key={accountId} accountId={accountId} csrfToken={csrfToken} />
    </main>
  );
}
