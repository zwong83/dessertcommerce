import { CustomerAccess } from "@/ui/customer-access";
import { AuthPage } from "@/ui/auth-page";
import { customerDestination } from "@/session-recovery";

export default async function CustomerSignIn({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <AuthPage>
    <CustomerAccess destination={customerDestination(next)}
      customerPhoneVerification={process.env.SWEETCOMMERCE_CUSTOMER_PHONE_VERIFICATION === "true"} />
  </AuthPage>;
}
