"use client";

import { PageRecovery } from "@/ui/page-recovery";
import "@/ui/page-recovery.css";

export default function GlobalError({ retry }: { retry: () => void }) {
  return <html lang="en">
    <body style={{ margin: 0 }}>
      <title>Page unavailable · Gather Dessert</title>
      <PageRecovery retry={retry} />
    </body>
  </html>;
}
