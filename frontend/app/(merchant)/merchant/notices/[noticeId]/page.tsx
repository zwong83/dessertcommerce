import Link from "next/link";
import { notFound } from "next/navigation";
import { readBackend } from "@/server/http/backend-client";
import { requirePageSession } from "@/server/http/page-session";
import { ApiProblem } from "@/server/http/problem";
import type { EventRead } from "@/ui/event-model";
import { NoticeResolution } from "@/ui/event-notice";
import { Icon } from "@/ui/icons";
import { uuid } from "@/ui/standard-model";
import "./notice.css";

export default async function MerchantNoticePage({ params }: { params: Promise<{ noticeId: string }> }) {
  const { accountId, role, csrfToken } = await requirePageSession("ADMIN");
  const { noticeId } = await params;
  if (!uuid.test(noticeId)) notFound();
  const notice = await readBackend<EventRead<"getMerchantNotice">>("admin/notices/" + noticeId).catch(error => {
    if (error instanceof ApiProblem && error.status === 404) notFound();
    throw error;
  });
  const sourceHref = notice.sourceType === "EVENT" ? "/merchant/events/" + notice.sourceId
    : notice.sourceType === "ORDER" ? "/merchant/orders/" + notice.sourceId : "/merchant/work";
  const sourceLabel = { ORDER: "View order", EVENT: "View catering event", WORK: "View work queue" }[notice.sourceType];

  return <main className="notice-page">
    <Link className="notice-back" href="/merchant/work?kind=NOTICE"><Icon name="arrow" size={17} /> Back to notices</Link>
    <header className="notice-heading">
      <h1>Notice delivery</h1>
      <Link className="button button-secondary" href={sourceHref}>{sourceLabel} <Icon name="arrow" size={17} /></Link>
    </header>
    <NoticeResolution key={accountId + ":" + notice.noticeId} notice={notice} session={{ accountId, role, csrfToken }} />
  </main>;
}
