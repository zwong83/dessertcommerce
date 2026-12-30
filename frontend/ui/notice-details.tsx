import type { Notice } from "./event-model";
import { Icon } from "./icons";
import { Time } from "./order-details";
import { label } from "./standard-model";

const channels = { WHATSAPP: "WhatsApp", SMS: "SMS", EMAIL: "Email" };

function DeliveryStatus({ status }: { status: Notice["status"] }) {
  const issue = status === "FAILED" || status === "UNKNOWN";
  const complete = status === "DELIVERED" || status === "RESOLVED";
  return <span className="notice-status" data-tone={issue ? "attention" : complete ? "complete" : "waiting"}>
    {issue && <Icon name="warning" size={16} />}
    {complete && <Icon name="check" size={16} />}
    {label(status)}
  </span>;
}

export function NoticeDetails({ notice }: { notice: Notice }) {
  return <section className="surface notice-details" aria-labelledby="notice-details-title">
    <h2 id="notice-details-title"><Icon name="inbox" /> Notice details</h2>
    <dl className="notice-facts">
      <div><dt>Notice type</dt><dd>{label(notice.milestone)}</dd></div>
      <div><dt>Recipient</dt><dd>{label(notice.recipientRole)}</dd></div>
      <div><dt>Delivery status</dt><dd role="status"><DeliveryStatus status={notice.status} /></dd></div>
      {notice.resolvedAt && <div><dt>Follow-up recorded</dt><dd><Time at={notice.resolvedAt} /></dd></div>}
    </dl>
    <div className="notice-guidance">
      <strong>{notice.status === "RESOLVED" || notice.status === "DELIVERED" ? "Delivery update" : "Next step"}</strong>
      <p>{notice.safeNextAction}</p>
    </div>
  </section>;
}

export function DeliveryAttempts({ attempts }: Pick<Notice, "attempts">) {
  if (!attempts.length) return <p className="notice-empty">No delivery attempts recorded.</p>;
  return <ol className="notice-attempts">{attempts.map(attempt => <li key={attempt.attempt}>
    <h3>Attempt {attempt.attempt}</h3>
    <dl className="notice-facts">
      <div><dt>Channel</dt><dd>{channels[attempt.channel]}</dd></div>
      <div><dt>Time</dt><dd><Time at={attempt.at} /></dd></div>
      <div><dt>Result</dt><dd><DeliveryStatus status={attempt.outcome} /></dd></div>
      {attempt.safeReason && <div><dt>Reason</dt><dd>{/^[A-Z_]+$/.test(attempt.safeReason) ? label(attempt.safeReason) : attempt.safeReason}</dd></div>}
    </dl>
  </li>)}</ol>;
}
