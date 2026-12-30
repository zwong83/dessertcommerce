"use client";

import { useState } from "react";
import { EventFeedback, EventForm, useEventCommands } from "./event-forms";
import { noticeResolution, type Notice } from "./event-model";
import { Icon } from "./icons";
import { DeliveryAttempts, NoticeDetails } from "./notice-details";
import { Select } from "./select";
import type { Session } from "./standard-model";

export function NoticeResolution({ notice, session }: { notice: Notice; session: Session }) {
  const commands = useEventCommands(session);
  const [disposition, setDisposition] = useState("");
  const [reason, setReason] = useState("");
  const needsFollowUp = notice.status === "FAILED" || notice.status === "UNKNOWN";
  return <>
    <EventFeedback commands={commands} />
    <div className="notice-layout">
      <NoticeDetails notice={notice} />
      <section className="surface notice-history" aria-labelledby="notice-attempts-title">
        <header>
          <h2 id="notice-attempts-title"><Icon name="list" /> Delivery attempts</h2>
          <button type="button" className="button-quiet" disabled={commands.busy} onClick={commands.refresh}>
            <Icon name="refresh" size={16} /> Refresh status
          </button>
        </header>
        <DeliveryAttempts attempts={notice.attempts} />
      </section>
      {needsFollowUp && <section className="surface notice-followup" aria-labelledby="notice-followup-title">
        <h2 id="notice-followup-title"><Icon name="edit" /> Record follow-up</h2>
        <p>Save what you’ve already done for the audit record. This won’t send another message.</p>
        <EventForm commands={commands} legend="Follow-up details" submit="Save follow-up"
          onSubmit={data => commands.json<"resolveNotificationFailure">("admin/notices/" + notice.noticeId + "/resolve", undefined,
            noticeResolution(data, notice), () => "Follow-up saved to the audit history.")}>
          <div className="notice-field">
            <label id="followup-label" htmlFor="followup-action">Action taken</label>
            <Select id="followup-action" aria-labelledby="followup-label" name="disposition" required
              value={disposition} onChange={e => setDisposition(e.target.value)}>
              <option value="">Select an action</option>
              <option value="MANUAL_CONTACT" data-description="You reached the recipient directly.">Contacted recipient</option>
              <option value="PROVIDER_RECONCILED" data-description="You confirmed the delivery result with the provider.">Verified with provider</option>
            </Select>
          </div>
          <div className="notice-field">
            <div className="notice-note-label">
              <label htmlFor="followup-notes">Reason for follow-up</label>
              <span>{reason.length} / 500</span>
            </div>
            <textarea id="followup-notes" name="reason" required rows={4} maxLength={500} value={reason}
              onChange={e => setReason(e.target.value)} aria-describedby="followup-help" />
            <small id="followup-help">Explain why you followed up and what you confirmed.</small>
          </div>
          <label className="notice-confirm"><input type="checkbox" required />
            I confirm that I completed this action and the details are accurate
          </label>
        </EventForm>
      </section>}
    </div>
  </>;
}
