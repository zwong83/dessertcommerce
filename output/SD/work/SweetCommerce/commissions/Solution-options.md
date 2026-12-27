# SweetCommerce · Referral commissions

Solution options for owner review • 26 December 2026 • Based on main `1aa9c0d`
[Business rules and examples](../../../../BRD/SweetCommerce/BRD-SweetCommerce-Sales-Commissions.en.md) · [Interactive prototype](../../../../BRD/SweetCommerce/Commission-preview.html)

### The decision in one view

```text
Mei shares MEI26 ─┬─ customer follows link ─ sign in ─┐
                  └─ customer enters code ────────────┤
                                                      ▼
                                 Confirm Mei, change, or remove
                                   │                    │
                            Mei confirmed          No referral
                                   │                    └─ Direct sale
                        Order or catering request
                                   │
              ┌────────────────────┼──────────────────────┐
          Cancelled         Waiting for payment     Paid + completed
          No earnings       or completion           One sale in that month
                                                           │
                                                Deduct included delivery
                                                Apply Mei’s monthly rate
                                                           │
              Mei sees her statement ◄──── Merchant reviews and approves
                                                           │
                                        Record payment or linked correction
```

Business journey CJ-01 · Proposed, COM-01–10 · Accountable reviewer to confirm. A rate or delivery exception pauses approval. Customers never see commission amounts.

## Pick a way to calculate

| Option | How it works | Consequence |
|---|---|---|
| Live report only | Recompute completed sales on every visit | Quick to build, but a late refund can change a previously paid figure without explanation. |
| **Live estimates and locked monthly statements** | Calculate open periods from business records. Save the exact breakdown on approval. Record later changes separately. | Recommended. The merchant can reconcile a payment down to the order, and staff can see their progress during the month. |
| Dedicated commission ledger from day one | Write an entry on each earning, reversal, rate correction and payout | Useful for split credit, multiple incentive schemes or very large reconciliation volumes. More recovery and duplicate-handling work. |

Use the existing Python service and PostgreSQL for the recommended option. Monthly aggregation and an approval record fit the existing application. A separate streaming platform would add another place to reconcile money.

## How people use it

| Surface | Proposed behaviour | Failure and recovery |
|---|---|---|
| Merchant → Sales team | Invite a salesperson, manage a unique code, set an effective month and show the change in RM before saving. | Show overlapping dates, missing rates and locked periods. Preserve the later scheduled rate when editing an earlier month. |
| Salesperson → My commission | Dedicated sign-in and personal view. Show referral sharing, selected month, pending sales, delivery, eligible amount, applied rate, earnings and last payment status. | Empty months show zero and a share action. Missing rate shows a review message. Never render another person's statement on an account switch. |
| Shop and catering | Keep a link through sign-in. Show a compact optional referral row before final review and within the catering request. | Recheck at submission. If the code changed or became unavailable, keep the cart or request intact and ask the customer to decide. |
| Merchant → Reports → Commissions | Compare salespeople by month, inspect the breakdown, resolve exceptions, approve and record external payment. | If a refund or edit changes the reviewed version, show the difference and require fresh approval. Never silently retry a payment record. |

The prototype uses a fixed demo date, 2 January 2027, so December can be reviewed and January can show an estimate. Select **Merchant**, set Mei's December rate to 7.25%, then return to **Salesperson**. December changes from RM 475.00 to RM 688.75. January stays at 6%, November stays paid, and Arif stays at RM 292.50. Use **Try referral link** and enter ARIF26 to exercise the replacement prompt. Switching between people is for the demo only.

## Reading the reports

| Question | Visual and interaction | How to reconcile |
|---|---|---|
| Are earnings growing? | Select Commission or Eligible sales in Monthly trend. Select any of the six months on the line to open its statement. | Expand View monthly figures for exact values. A dashed segment marks an incomplete month. Suppress the percentage comparison during that month. |
| Where do eligible sales come from? | Sales mix splits the selected month's eligible MYR between normal orders and catering. The center shows the number of completed sales. | Both amounts add up to total eligible sales. In Mei's December example, RM 7,600 from catering and RM 1,900 from normal orders contribute 80% and 20% respectively. Pending work stays outside the chart. |
| How do team members compare? | Merchant only. Team comparison sorts people by the selected measure and shows amounts on a common scale. | Salespeople have different rates. Comparing commission and eligible sales separately avoids confusing the two measures. |
| What still needs to be paid? | Merchant only. Commission status groups December's RM 767.50 by review, approved but unpaid and paid. | After approving Mei, RM 475 is approved but unpaid and RM 292.50 awaits review. Recording payment moves the same RM 475 to paid exactly once. |

July through October are additional fictional records for the trend. Personal charts use only the selected demo account. Team charts cover referred sales and exclude unassigned transactions. The transaction filter only changes the list below the report.

## What the current app can reuse

| Source checked at baseline | Finding and implication |
|---|---|
| [Identity](../../../../../backend/sweetcommerce/enums/identity.py), [account schema](../../../../../db/migrations/0001-standard-ordering.sql), [page session](../../../../../frontend/server/http/page-session.ts) | Only CUSTOMER and ADMIN exist. ADMIN is unique. Add separate restricted sales access. Derive self-service access from the authenticated identity. Review database constraints, invitation, recovery, expiry, suspension, session contracts and every two-role fallback. A shared merchant password would expose the whole business. |
| [Order review](../../../../../backend/sweetcommerce/order/application.py) and [event requests](../../../../../backend/sweetcommerce/events/domain.py) | Bind the confirmed selection to the reviewed order or original request. Keep a durable owner even if the public code changes. One source may have many receipts or quote versions, but only one earning owner. |
| [Standard order schema](../../../../../db/migrations/0001-standard-ordering.sql) and [fulfilment](../../../../../backend/sweetcommerce/fulfilment/application.py) | The total already includes the fee. Starting from the subtotal and deducting the fee again understates earnings. Track additional delivery amounts separately. Completion can be followed by further changes. Capture the completion transition explicitly and review reopenings. |
| [Catering quotes](../../../../../backend/sweetcommerce/events/domain.py) and [completion](../../../../../backend/sweetcommerce/events/application.py) | The quote total lacks a dedicated delivery component. Add an included-delivery field on the quote, from zero to its total. Retain the accepted version. Give extra lines a classification. Never parse descriptions or depend on hidden invoices. |
| [Payment report](../../../../../backend/sweetcommerce/reporting/infrastructure.py) and [Malaysia periods](../../../../../backend/sweetcommerce/reporting/domain.py) | Existing reports group verified money by occurrence time and combine standard adjustments. Reuse verified facts and MYT month boundaries. Build a separate completion-based view. Aggregate receipts by source before joining to sales to avoid multiplying the totals. |

## Proposed records and controls

| Information to retain | Review rule |
|---|---|
| Staff identity, public display name, code history and active status | New links resolve only active public codes. A code grants no dashboard access. Clear or bind pending referrals across login boundaries. |
| Referral decision, source type and reference, salesperson, selection method and correction history | Store at submission with the order or event. Validate again against the server record. Duplicate submissions return the original result. |
| Rate history by salesperson and first effective month | One version per starting month with edit history. Read the applicable rate for the completion month. Record the rate used when approving. |
| Earned sale, completion instant, attributed owner, final sale, delivery, refunds, exclusions and evidence | Use integer sen and rates in hundredths of a percent. Hold unresolved exceptions. Correct a reopened source by its difference, without a second full credit. |
| Statement and lines, approval version, correction references and payment record | One statement per person per MYT month. Protect approval against changes to source facts and rates. Link every subsequent adjustment to its original earning and prior corrections. |

For support, retain the actor, change reason, business references, timestamp, trace and request IDs. Keep customer contact details, session credentials and raw payment evidence out of sales screens and routine logs. Reconcile an open month against source references before closing. If processing fails, resume from saved records and check for duplicate entries.

## Proposed rollout and design status

1. Confirm D1–D4 in the BRD. Agree first eligible month, exceptions, access and account recovery. Do not silently attribute historical orders.
2. Add the sales identity, invitations and referral capture for both channels. Pilot with test staff and verify isolation.
3. Reconcile monthly estimates against a manual calculation before allowing approvals. Verify historical rates, delivery refunds, reopened orders and prior-month corrections.
4. Enable approvals and external payment records after merchant review. Preserve read access to approved history if new calculations are suspended.

**Scope of this review.** This is a business solution proposal and interface prototype. [SA 1.2](../../../../SA/SA-SweetCommerce.md) and [SD index 0.5](../../../SD-SweetCommerce-index.md) predate the sales role. The existing [commercial contract 0.4.1](../../../contracts/sweetcommerce-v1.0.4.1.openapi.json) has SHA-256 `73f018e6da67e01a0486a90107c9e3fc86ada4f3b7bab3a2b64849bfdb9c9f5c`. It remains unchanged.

| Formal design step | Outcome |
|---|---|
| 1 · Establish baseline | Blocked for formal approval. COM-01–05 confirmed, COM-06–10 proposed. Owner policy decisions and commission-specific analysis are outstanding. |
| 2 · Shared contract | Pending agreed identity, referral, statement and correction rules. |
| 3 · Review contract | Pending a commission contract and both branch reviews. |
| 4 · Detailed design | Pending contract review. No production schema or code changes. |
| 5 · Reconcile | Pending integrated design and access decisions. |
| 6 · Assemble | Pending the agreed technical baseline. |
| 7 · Verify | Pending implementation design review. Prototype checks cover three views at five widths, referral switching, individual rate changes, approval lock, payment simulation and reset. They do not verify server enforcement. |
| 8 · Handoff | Pending owner review. Contract, backend, frontend, integration, data, middleware and overall system design readiness remain open. |

This assessment is separate from the approved application baseline. No existing interface or production setting was changed.
