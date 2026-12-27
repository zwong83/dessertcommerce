"use client";

import { useTransition } from "react";
import { Icon } from "./icons";

type RecoveryProps = {
  retry?: () => void;
  back?: { href: string; label: string };
  missing?: boolean;
};

function RecoveryIllustration({ missing }: { missing: boolean }) {
  return <div className="recovery-illustration" aria-hidden="true">
    <svg width="176" height="144" viewBox="0 0 176 144" fill="none">
      <circle cx="88" cy="73" r="58" fill="var(--recovery-blush)" />
      <g stroke="var(--recovery-ink)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <ellipse cx="88" cy="116" rx="46" ry="6" fill="var(--recovery-paper)" />
        <path d="M59 106V69h58v37c-14 8-44 8-58 0Z" fill="var(--recovery-paper)" />
        <path d="M59 69c0-13 58-13 58 0v13c-6 8-12-8-19 0s-13-9-20-1-15 1-19-2Z" fill="var(--recovery-accent)" />
        <path d="M88 57V43m-5-4c-1-5 3-7 5-12 5 5 8 11 3 14-3 2-7 1-8-2Z" />
        <path d="M77 94v2m22-2v2" />
        {missing ? <path d="M83 103c2-3 8-3 10 0" /> : <path d="M84 103h8" />}
        <path d="m137 38 2 6 6 2-6 2-2 6-2-6-6-2 6-2 2-6Zm-99 39 2 4 4 2-4 2-2 4-2-4-4-2 4-2 2-4Z" fill="var(--recovery-gold)" />
      </g>
      <circle cx="133" cy="102" r="15" fill="var(--recovery-paper)" stroke="var(--recovery-line)" />
      <text x="133" y="108" textAnchor="middle" fill="var(--recovery-ink)" fontSize="18" fontFamily="system-ui" fontWeight="650">{missing ? "?" : "!"}</text>
    </svg>
  </div>;
}

export function PageRecovery({ retry, back = { href: "/", label: "Back to Gather Dessert" }, missing = false }: RecoveryProps) {
  const [pending, startTransition] = useTransition();
  return <main className="page-recovery">
    <section className="recovery-card" aria-labelledby="recovery-title" aria-busy={pending}>
      <a className="recovery-brand" href="/"><Icon name="cake" size={18} />Gather Dessert</a>
      <RecoveryIllustration missing={missing} />
      <div className="recovery-status">{missing ? "404 · Page not found" : "Page unavailable"}</div>
      <h1 id="recovery-title">{missing ? "This page is out of reach" : "A little hiccup along the way"}</h1>
      <p role="status">{missing
        ? "We couldn’t find this page. The address may have changed, or the link may be incomplete."
        : "We couldn’t load this page right now. Try again, or head back and continue from there."}</p>
      <div className="recovery-actions">
        {retry && <button type="button" disabled={pending} onClick={() => startTransition(retry)}>
          <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 7v5h-5M4 17v-5h5M6.1 7a7 7 0 0 1 11.5-1L20 9M4 15l2.4 3A7 7 0 0 0 18 17" />
          </svg>
          {pending ? "Trying again…" : "Try again"}
        </button>}
        <a className={retry ? "recovery-secondary" : "recovery-primary"} href={back.href}>
          {back.label}<Icon name="arrow" size={17} />
        </a>
      </div>
      <div className="recovery-footnote">{missing ? "Something sweet is waiting at the shop." : "Still having trouble? Give it a moment, then try again."}</div>
    </section>
  </main>;
}
