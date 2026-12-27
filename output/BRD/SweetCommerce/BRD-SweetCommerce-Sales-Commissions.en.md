# Gather Dessert · Monthly sales commissions

SweetCommerce • Business requirements addendum • Draft 0.1 • 26 December 2026
Business owner per project index — zwong • Reviewers to confirm • Approval pending

[Try the interactive example](Commission-preview.html) · [Compare solutions and review current system constraints](../../SD/work/SweetCommerce/commissions/Solution-options.md)

## 1. What the team needs

A salesperson needs to know which sales earned commission, what was excluded and how much to expect. A merchant needs to set rates by month and reconcile everyone's statements without giving sales staff access to customer records or the merchant portal.

The owner's request and three follow-up answers on 26 December confirm the formula, referral method, completion basis and individual effective-month rates. This addendum extends [the original reporting requirements](BRD-SweetCommerce.en.md#13-reporting-and-analytics). It leaves order pricing and the existing payment report unchanged.

**Monthly commission = salesperson's rate for that month × (eligible monthly sales including delivery − delivery charged on those same sales).**

| December example for Mei | Sales | Delivery included | Eligible amount |
|---|---:|---:|---:|
| Catering C-1208, paid in two instalments | RM 8,000 | RM 400 | RM 7,600 |
| Delivery order O-1218 | RM 1,200 | RM 50 | RM 1,150 |
| Delivery order O-1219 | RM 800 | RM 50 | RM 750 |
| **Total** | **RM 10,000** | **RM 500** | **RM 9,500** |

At an illustrative **5%**, Mei earns **RM 475.00**. A separate RM 1,000 deposit for a January event contributes zero in December. If the event completes in January fully paid at RM 2,000 including RM 100 delivery and Mei's January rate is 6%, it earns RM 114.00 in January. The RM 1,000 deposit is part of RM 2,000.

## 2. Scope and acceptance

All rows are Must priority for the proposed first release. Confirmed means owner-directed. Proposed means a recommendation awaiting review. No rate, launch date or payout calendar has been approved.

| ID | Decision | Requirement | Acceptance |
|---|---|---|---|
| COM-01 | Confirmed | Give each salesperson their own sales and commission view. | A salesperson sees their own month, credits, deductions, rate and commission. |
| COM-02 | Confirmed | A customer identifies the salesperson using a referral link or code. | Both methods credit the same person for the same code. |
| COM-03 | Confirmed | Credit normal orders and catering in the month completed when fully paid. | A quote, open balance, proof awaiting review or deposit alone earns zero. |
| COM-04 | Confirmed | Merchant sets a percentage per salesperson starting in a selected month. | A change from January leaves December and other people unchanged. |
| COM-05 | Confirmed | Apply that percentage once to monthly sales less monthly delivery fees. | The December example returns exactly RM 475.00. |
| COM-06 | Proposed | Merchant invites, suspends and manages salespeople. Each active person has a unique shareable link and code. | Suspension stops new referrals and access. Existing credits survive. Retired codes cannot be reassigned. |
| COM-07 | Proposed | Allow one salesperson per transaction and preserve their attribution through fulfilment. | Customer can confirm, change or remove a referral before submission. Prices stay unchanged. |
| COM-08 | Proposed | Show a statement with a sale-by-sale breakdown and explain pending or excluded items. | A person can reconcile each amount using a reference, dates, type, sales, delivery and status, without customer contact or payment details. |
| COM-09 | Proposed | Merchant reviews, approves and records payment for each person's statement. | Approval freezes the calculation. Recording an external payment changes status once and transfers no funds. |
| COM-10 | Proposed | Keep attributable corrections and refunds traceable. | Every adjustment identifies the original sale, affected statement, date, reason and author. Repeating a request cannot duplicate credit. |

**Outside the first release** — automatic bank transfers, payroll and tax handling, tiers, split commissions, customer discounts, lifetime referral ownership, and importing past sales without evidence. Existing capacity, checkout prices, notifications, invoice visibility and fulfilment policies continue unchanged.

## 3. Referral journey

1. Merchant invites Mei and sets her first rate and month. Mei copies her link or shares her short code. Public links contain no phone number or private account identifier.
2. A customer follows the link before signing in. The shop keeps the candidate through sign-in and shows the public salesperson name and code at checkout or on the catering request. Customers arriving directly can type a code.
3. A different link never silently replaces a confirmed choice. Show both names and ask which to use. Changing a confirmed code requires a fresh order review. Invalid, suspended or expired codes show a clear choice to retry or continue without a referral. No silent substitution.
4. Record one credit owner on order submission or catering request submission. Quote replacements, rescheduling, later payments and a retry of the same submission retain this owner. Clear the used referral after success. A failed submission keeps the customer's choice.
5. Direct sales are labelled **Unassigned** and excluded from individual commissions. An authorized merchant can correct mistakes before approval with a reason and history. Afterwards use a linked correction. Never infer credit from who verified payment.

Proposed scope is one purchase or event request per referral. Expire unused links saved in the browser after seven days, clear on sign-out or account change, and retain an explicit removal until a new selection. A shareable code itself stays valid until retired. Block verified self-referrals. Flag uncertain matches for merchant review.

## 4. Month and money rules

| ID | Proposed interpretation | Example or exception |
|---|---|---|
| R1 | Use calendar months in Malaysia time, from local midnight on day one up to the next month's first instant, exclusive. Anchor to the completion record. | A 31 December order completed 1 January uses January's rate. If payment verification arrives after completion, hold until verified and attribute back to completion month. Use a linked correction if already approved. |
| R2 | Use the most recent rate effective on or before the earning month until superseded. Allow 0–100% to two decimal places. | No rate means **Needs rate** and blocks approval. An explicit 0% is valid. Display the affected months and estimated difference before confirming a change. Never change an approved month. |
| R3 | Use the final agreed, verified amount including delivery once. Count each completed order or event once, regardless of receipt count. Exclude overpayments, open cases and unapplied amounts. | Cancelled, expired, rejected, no-show and unpaid work earns zero. Reopened work is reviewed before earning again. |
| R4 | Deduct only delivery billed to the customer within those sales. Pickup and customer-arranged delivery have zero merchant delivery unless an additional fee was actually charged. | RM 100 of products plus RM 15 delivery gives RM 100 eligible. A later RM 5 delivery adjustment adds RM 5 on each side, leaving RM 100. Actual courier cost is a separate expense. |
| R5 | Require the merchant to identify the delivery portion inside the final catering price, including explicit zero. | RM 400 delivery within RM 8,000 must leave RM 7,600. Never add RM 400 to the price again. Missing or excessive delivery blocks statement approval. |
| R6 | Include agreed products and catering services. Classify extra charges before close. Exclude damage, loss, penalties and non-sales reimbursements from both sides. | An extra dessert earns commission. A replacement fee for a broken stand does not. An unclear amount goes to review. |
| R7 | Track money in sen. Sum amounts first, apply the percentage, then round once to the nearest sen with halves up. | Two RM 0.10 sales at 5% earn RM 0.01 together. Rounding each separately would overpay. |
| R8 | Net confirmed refunds against their original components. Pending refunds hold review. | Refunding RM 20 delivery reduces sales and delivery equally, leaving commission unchanged. Refunding RM 20 of dessert reduces the base by RM 20. A full reversal leaves no earnings on the sale. |

**Closed-month example.** A customer receives a RM 200 product refund in January for Mei's approved December sale. Recalculate the original December entitlement at 5% from RM 475 to RM 465. Show a separate **−RM 10** correction on the next open statement. January's 6% does not apply to the correction. Compare against all previously posted corrections so subsequent refunds cannot reverse the same amount twice. Keep negative balances visible for merchant review. Any carry-forward or recovery requires a confirmed policy.

## 5. Responsibilities and monthly review

| Actor | Can do | Cannot do |
|---|---|---|
| Customer | Apply, confirm, replace or remove the referral and review the payable price | See rates, earnings or staff lists |
| Salesperson | Share their own referral, filter their own statements by month and inspect individual entries | View another person's numbers, customer addresses, proofs or payment references, set rates, edit assignments or approve |
| Merchant | Manage staff, rates, corrections, statement approval and external payment records | Silently edit approved earnings or pay twice |

**Proposed lifecycle** — During the month display an estimate. After month end, review exceptions and reconcile receipts, exclusions, fees and refunds. Approve each person's statement separately. Record the payment date and reference when paid outside SweetCommerce. Keep all prior versions and correction history. Resolve disputes through the merchant before approval or a documented correction later. Multiple open screens must refresh stale figures before approval.

**Report reconciliation** — Show eligible sales, less delivery, eligible amount, rate, earned commission, earlier corrections and amount payable separately. Group direct sales separately. A merchant comparing cash received with commission sales can identify deposits awaiting completion, prior-month receipts for work completed this month, exceptions and refunds. The two reports can legitimately differ.

## 6. Acceptance, risks and rollout

| Test | Evidence required | Covers |
|---|---|---|
| U1 | Follow a link through login and submit a normal order. Repeat using a typed code on a catering request. A retry, new quote or later balance does not change or duplicate credit. | COM-02, 07 |
| U2 | Replace and remove codes, try an invalid code, suspend a salesperson between review and submission, then complete without referral explicitly. No price or hidden ownership change. | COM-06, 07 |
| U3 | Reproduce December and January examples, midnight boundary, pickup, unresolved proof, cancelled work and missing delivery. | COM-03–05, R1–R6 |
| U4 | Schedule two different staff rates, test zero and missing rates, the sen rounding example and two simultaneous approvals. Only one approval succeeds. | COM-04, 05, 09, R2, R7 |
| U5 | Try another salesperson's reference or report and unauthorized merchant actions. No data or private fields are disclosed. Suspended sessions lose access. | COM-01, 06, 08 |
| U6 | Verify delivery-only, product and full refunds before and after approval. Replay a refund, reopen an order and record payment twice. No duplicate earnings or deductions. | COM-09, 10, R3, R8 |
| U7 | Reconcile a sample month with the merchant's independent calculation, including direct sales, split receipts and exceptional charges. Verify restoration preserves approved figures and history. | COM-01–10 |

**Proposed launch gates** — No unexplained sen difference in the pilot month, no duplicate credits in replay tests and no cross-person records in access tests. Merchant reviews the reconciliation and approves the business rules. Baselines, delivery dates, reporting freshness targets, retention period and operational reviewers remain open. On an error, hold affected statements, preserve completed sales and resume review after reconciliation. No external payroll integration or real money movement is requested.

## 7. Decisions for the merchant

| Decision | Recommendation | Why it matters |
|---|---|---|
| D1 · What does delivery mean? | Customer-billed delivery, captured separately even for catering | A RM 50 fee with RM 40 courier cost produces two different bases. |
| D2 · How long does a referral last? | One successful submission, seven-day unused selection, explicit change, direct sales unassigned | Prevents the first salesperson claiming every future order. |
| D3 · What can earn or reverse commission? | Apply R3–R8, classify extras and use original-rate corrections after close | Protects approved statements and avoids paying on delivery or damage. |
| D4 · Who closes and pays? | Merchant approves monthly and records external payment. Hold negative balances for a decision. | Separates estimated earnings from money actually paid. |

Approval pending for D1–D4, invite and recovery process, access retention and first eligible month. Owner review is the next business step. This draft and its simulated examples do not authorize payouts or change the running application.
