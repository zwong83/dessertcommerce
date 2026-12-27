# Salesperson access

This change separates a sales login from a customer login in the single-store application. The merchant’s public salesperson name and code stay on the sales record. The private display name, contact details and credentials belong to the salesperson account.

## Authentication and authorization decisions

1. **Complete — Identity and scope.** Only the merchant invites salespeople. An invitation proves possession of the private link. The supplied phone number and email are contact information, with no OTP verification. Credentials are unique within the salesperson role. Customer purchases require a separate customer account.
2. **Complete — Mechanism and ownership.** FastAPI creates an opaque session using the existing identity service. The session resolves to the role in PostgreSQL. The browser cannot designate its role or pick the owner of a personal report. No new identity provider, JWT or signing key is needed.
3. **Complete — Verification and permissions.** Merchant invitations contain a random single-use secret. The browser reads the URL fragment into memory, removes the fragment and sends the secret only in the same-origin setup body. PostgreSQL stores the digest. The service locks the active, unclaimed record and creates the account, Argon2id password hash, session and sales binding in one transaction. A failed registration rolls back the claim. A replacement link invalidates its predecessor.
4. **Complete — Session lifecycle and enforcement.** Setup and login issue fresh sessions using the configured expiry. One browser profile has one current session cookie. Session reads require an active account, profile and sales record. Suspension revokes current sessions and unused invitations in the same transaction. Reactivation requires a fresh login. A password change verifies the old password and revokes other sessions. Logout revokes the current session. A page that is already open can show data previously delivered until it refreshes.
5. **Complete — Browser and service boundaries.** The existing Secure, HttpOnly, SameSite=Lax host cookie is shared by the three sign-in flows. Login and setup require the configured origin. Authenticated writes also require CSRF. Sales reports read a consistent snapshot and filter by the current account. Referral attribution locks the sales row when submitting an order or catering request. The API rejects a match to the former customer account or either customer phone field. Different, unverified contact details can evade phone matching. A shared number may also block a legitimate referral.
6. **Complete — Failures and audit.** Invalid credentials return a generic 401. An ended session clears the cookie and redirects sales pages to salesperson sign-in. Wrong-role requests return 403. Invalid, expired or reused links return 422. Duplicate salesperson credentials return 409. The existing password attempt budgets apply to setup and login. Service outages do not grant access. Audits record invitation, join, access and credential actions without plaintext links or credentials.
7. **Complete — Local verification.** The isolated PostgreSQL tests cover migration, concurrent claims, role and owner isolation, self-referral, expiry, suspension and password changes. The Next.js and FastAPI bridge covers real order and catering attribution. A local Chromium run covered merchant invitation, setup, dashboard, referral, password change, logout, login and suspension recovery.

## Access matrix

| Operation | Required actor | Enforcement |
|---|---|---|
| Set up a sales account | Holder of an active invitation, valid for 72 hours | Identity registration and sales row lock |
| Sign in to sales | Active salesperson with the matching username and password | Dedicated credential lookup and active binding recheck |
| Read sales profile or change password | Salesperson, own account only | Session account ID and profile query |
| Read personal sales, targets and commission | Salesperson, own sales record only | Commission route role and report owner filter |
| Manage invitations, rates, targets and payments or view team reports | Merchant | Admin routes and service role checks |
| Resolve referral, submit order or request catering | Customer | Customer routes and referral eligibility check |

The [OpenAPI extension](contracts/commissions-v1.openapi.json) defines the four sales authentication endpoints. The former customer membership and join endpoints have been retired.

## Upgrade

Apply migration 15 before serving the new version. Keep a database backup. The migration detaches customer logins, retaining the original customer reference for self-referral checks. It preserves sales identifiers, order and catering attribution, rates, targets and statement history. It never copies credentials.

In **Sales team**, use **New setup link** on each existing active salesperson marked **Setup required**. Share the link privately with the intended person. Their code can receive new referrals once setup is complete. Unclaimed, unexpired links still work. Restoring an old application build alone will not reverse the database change.
