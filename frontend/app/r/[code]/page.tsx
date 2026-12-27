import { cookies } from "next/headers";
import { readSessionProbe, type BackendRead } from "@/server/http/backend-client";
import { ApiProblem } from "@/server/http/problem";
import { sessionCookieName } from "@/server/http/request";
import { ReferralLink } from "@/ui/referral-link";

export const metadata = { robots: { index: false } };

async function customerId() {
  if (!(await cookies()).has(sessionCookieName)) return null;
  try {
    const session = await readSessionProbe<BackendRead<"getSession">>("session");
    return session.role === "CUSTOMER" ? session.accountId : null;
  } catch (error) {
    if (error instanceof ApiProblem && [401, 403].includes(error.status)) return null;
    throw error;
  }
}

export default async function ReferralPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <ReferralLink code={code} accountId={await customerId()} />;
}
