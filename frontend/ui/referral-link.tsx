"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { referralCode, referrals } from "./referral-model";

export function ReferralLink({ code, accountId }: { code: string; accountId: string | null }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const destination = accountId ? "/shop" : "/login";

  useEffect(() => {
    let normalized: string;
    try {
      normalized = referralCode(code);
    } catch {
      setError("This referral link is invalid. You can enter a code at checkout or on your catering request.");
      return;
    }
    try {
      referrals.follow(normalized, accountId);
    } catch {
      setError("This browser could not save your referral. Enter " + normalized + " at checkout or on your catering request.");
      return;
    }
    router.replace(destination);
  }, [accountId, code, destination, router]);

  return <main className="shell-body">
    <h1>Gather Dessert</h1>
    {error ? <section><p role="alert">{error}</p><p><Link replace className="button" href={destination}>Continue</Link></p></section>
      : <p role="status">Opening the shop with your referral…</p>}
  </main>;
}
