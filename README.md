# DessertCommerce

SweetCommerce is Gather Dessert’s standard-order and catering booking application with separate customer and merchant routes. Catering includes dessert table services. Both ordering journeys use the same published product catalogue. Next.js, React and TypeScript serve both surfaces. FastAPI serves the versioned API, and an independent Python worker handles durable work on PostgreSQL 16. The delivery checklist lives in [OpenSpec](openspec/changes/standard-dessert-ordering/tasks.md).

The Next.js application lives in `frontend/`, including its routes, UI and API contracts. Its `server/http/` helpers forward requests to Python, read sessions and format web errors. The Python API, business logic, database access and worker live in `backend/`. Local launchers live in `scripts/`. Run the npm commands from the repository root; they select `frontend/` as the Next.js project directory.

## Run with the installed PostgreSQL database

Use Node.js 22.13 or newer, Python 3.12, and PostgreSQL 16. The launcher starts Next.js, FastAPI, and the Python worker against the installed `sweetcommerce_local` database. Set `SWEETCOMMERCE_PYTHON` to use a different Python 3.12 environment with the same dependencies.

### Windows and IntelliJ IDEA

From the repository root in PowerShell, install the Node.js packages, create the Python environment if needed, and install uv once into it:

```powershell
npm ci
$sweetVenv = Join-Path (Split-Path -Parent (Get-Location).Path) '.venv'
if (-not (Test-Path "$sweetVenv\Scripts\python.exe")) { py -3.12 -m venv $sweetVenv }
& "$sweetVenv\Scripts\python.exe" -m pip install uv==0.13.8
npm run python:sync
```

Open the project in IntelliJ IDEA. For Python editing, enable the Python plugin and select `.venv\Scripts\python.exe` in the parent `DessertCommerce` folder as an existing Python SDK. The launcher prefers that interpreter on Windows. If `SWEETCOMMERCE_PYTHON` is set in the run configuration, point it to the same interpreter or remove the override.

Python dependencies are declared in `pyproject.toml`. The `dev` group holds test dependencies. When you click **Run** for **SweetCommerce Persistent**, uv syncs the selected virtual environment from `uv.lock` before the app starts. The launcher uses an inexact sync so it keeps tools such as uv and pip in that environment. Use `npm run python:sync` when you want to install dependencies without starting the app.

To add a backend dependency, run the following from the repository root with the package name you need. Add `--dev` for a test-only dependency. Commit both `pyproject.toml` and `uv.lock`. You can also click **Run** to do the sync.

```powershell
& ..\.venv\Scripts\python.exe -m uv add --no-sync package-name
npm run python:sync
```

Customer sign-up creates a password account without a verification code by default. Enter a contact number, such as `+60000000003`, and use a password of at least 8 characters with a lowercase letter, an uppercase letter, a digit and a punctuation symbol. Customer login uses username and password. Set `SWEETCOMMERCE_CUSTOMER_PHONE_VERIFICATION=true` on both the frontend and API to restore phone login and require verification during sign-up. See the [customer authentication extension](output/SD/customer-authentication.md).

Merchant login uses username and password. The login card explains how to obtain a private setup link. Opening that link displays the merchant registration form. Set `SWEETCOMMERCE_MERCHANT_CODE_AUTHENTICATION=true` in the run environment to also offer code login and recovery.

Install PostgreSQL 16 in the default Windows location. From the repository root, run `& ..\.venv\Scripts\python.exe .\scripts\setup-local-postgres.py` and enter the installer password for the PostgreSQL user `postgres`. The script creates `sweetcommerce_local` and its three application roles and saves their connection settings and the local identity key in the Git-ignored `.env.persistent.local`.

Run **SweetCommerce Persistent** in IntelliJ or use `npm run dev:persistent`. The launcher starts the installed Windows PostgreSQL server if needed and applies migrations. Open `http://127.0.0.1:3000`. Accounts, orders, and invoice templates are retained across restarts. The local app uses simulated delivery and verification. To restore customer code verification, set `SWEETCOMMERCE_CUSTOMER_PHONE_VERIFICATION=true` in the local settings file and restart the app.

To set up the merchant without a verification code, start **SweetCommerce Persistent** to apply the migrations. In IntelliJ's Windows PowerShell terminal at the repository root, run `npm.cmd run merchant:setup -- --phone +60123456789` with your own international phone number. Use `npm.cmd` explicitly so Windows PowerShell forwards the `--phone` option correctly. Open the generated link and fill in the Sign up form. The link expires in 30 minutes and can be used once. Keep it private. When credentials are already set up, log in with the existing username and password.

### Open PostgreSQL in IntelliJ's terminal

Run this in IntelliJ's PowerShell terminal and enter the password you set for the `postgres` user during installation.

```powershell
& "C:\Program Files\PostgreSQL\16\bin\psql.exe" -h 127.0.0.1 -p 5432 -U postgres -d sweetcommerce_local -W
```

At the `sweetcommerce_local` prompt, use `\conninfo` to check the connection, `\dt sweetcommerce.*` to list the application tables, or `\q` to exit.

## iPhone Home Screen web app

The frontend includes a standalone web manifest, Gather Dessert PNG icons and an Apple touch icon. On iPhone, open the HTTPS website in Safari, choose **Share → Add to Home Screen**, enable **Open as Web App** if available, then **Add**. Installation does not require an App Store release.

The service worker registers only in production on secure contexts. It caches only `/offline.html`; account pages, orders, invoices, API responses and payment requests are never cached by it. Offline navigation shows a reconnect message. It does not queue or replay purchases/uploads. After a lost connection during submission, inspect the order status before retrying. Offline support starts after the first successful online visit and worker installation.

### Use a stable private address from your phone

For personal testing, `npm run phone` uses [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve) and the installed local database described above. It runs a production build with test ordering settings. Changes to accounts and orders persist in `sweetcommerce_local`. Use test data only. Password sign-in works without a code. The launcher disables simulated verification codes on the phone.

1. Install [Tailscale](https://tailscale.com/download) on the PC and phone. Sign in to the same private Tailscale network on both and connect them. Use a network you trust. Other devices allowed by its access rules can reach the shop, and the HTTPS certificate makes the device DNS name public.
2. Stop **SweetCommerce Persistent** if it is running. From the repository root, run `npm.cmd run phone` in PowerShell. Follow the Tailscale prompt to enable HTTPS if needed. Leave the terminal open and the PC awake.
3. Once Next.js and Serve are ready, open the printed HTTPS address including `:8443` in Safari. Check that the shop opens, then add it to the Home Screen. Replace any old icon pointing to a temporary preview. Use this same HTTPS address on the PC for sign-in.
4. Press **Ctrl+C** to stop sharing. Run `npm.cmd run phone` again to resume. The address stays the same while the Tailscale device and network DNS names stay the same. The app needs the PC online and both devices connected to Tailscale.

This mode reserves HTTPS port 8443 on Tailscale for the web interface. The API, database and Next.js listener stay on loopback. For a public shop or access while the PC is off, see [Deploy with shared state](#deploy-with-shared-state).

### Local checks

For a production-like local check, build an isolated copy with `npm run build`, then run `npm run start`. `npm run dev:persistent` remains a development launcher and does not register the worker. An iPhone cannot reach the PC through `localhost`. Configure the backend's allowed origin to match the HTTPS address. Keep origin checks enabled and PostgreSQL private.

Regenerate committed icons from the existing logo with `node scripts/generate-pwa-icons.mjs`. When changing offline content, increment the version in `frontend/public/sw.js`. Worker updates delete only this app's older public-fallback caches. To roll back offline support, ship a replacement worker that clears those caches and unregisters itself; simply removing the registration component does not remove existing installed workers.

Before release, check Add to Home Screen, standalone navigation, sign-in, image upload, PDF download, reconnect behaviour and updates on a physical iPhone. Desktop and simulated worker checks do not establish iOS compatibility.

## Sales referrals and commissions

Restart **SweetCommerce Persistent** after updating. Migration 15 separates salesperson logins from customer accounts. Back up the database before upgrading. Apply the migration before serving the new app. A preview needs its own migrated database if production still uses schema 14.

**Existing salespeople need a new setup link.** Under **Sales team**, select the existing person and choose **New setup link**. Their referral code, sales history, targets, rates, approved statements and payments stay on that record. Their customer account and orders stay separate. Sales access and new referrals pause until they finish setup. A suspended person must first be reactivated. Unused, unexpired invitations still work.

1. Open **Merchant → Sales & Commissions → Sales team → Invite salesperson**. Enter the public name, a unique code, the starting month and the percentage. Send the one-time setup link privately. It expires in 72 hours. Generating a replacement invalidates the previous one.
2. The salesperson opens the private link while signed out and creates a dedicated username and password. Reopen the original link if the page is refreshed. Later, use **Salesperson sign-in** in the footer or `/sales/login`. Open **My referral** in `/sales` to share the public `/r/CODE` link or code with customers. Use an address the recipient can reach. Password changes and logout are under **My profile**.
3. A customer can review, change or remove the referral at checkout or when requesting catering. A saved selection lasts up to seven days on that browser and clears after successful submission or sign-out. With browser storage blocked, enter the code manually.
4. For catering, specify the delivery amount already included in the quote, including zero. Classify extra charges. For partial refunds involving both sales and delivery, specify the refunded delivery amount. Ambiguous amounts require review.
5. Select a completed month in **Commissions**. Review each salesperson's breakdown and corrections before approving. Record a payment reference after paying externally. Recording the reference does not move funds.

**Overview** and **Sales performance** show fully paid, completed referrals after confirmed refunds, including delivery. Presets show completed periods in Malaysia time. Use **Custom** for the current day or any range of up to 366 days. Select a previous period, the same dates last year or an adjacent interval for comparison. Growth is undefined if the earlier period had no sales.

In **Sales targets**, select a salesperson and set a recurring monthly goal in RM. Enter zero to clear it from a selected month. Goals are prorated by calendar day for partial months. Each salesperson sees their own progress under **My targets**. Targets and growth filters have no effect on commission calculations.

The completion month in Malaysia time determines the rate. Only fully paid, completed sales qualify. Commission is the rate times monthly sales less included delivery, rounded once to the nearest sen. At 5%, RM 10,000 of sales including RM 500 delivery earns RM 475. Approved statements stay locked. Later changes appear in the first open month after the original statement using its original rate. Missing rates, unresolved allocations and negative balances block approval.

See [salesperson access and migration](output/SD/salesperson-access.md) for session, permission and self-referral rules.

## Backend processes

### Shared catalogue and catering

Merchants add products in four stages: category, product basics, preview, and completion. A batch can contain multiple products in one category. Save as draft keeps products private; Publish makes them available in the shop. Include in catering defaults to on and controls whether a product also appears in the catering picker. Normal orders start at 1, while each included product's catering minimum defaults to 20 and can be edited. Catering selection totals are estimates; the merchant's quote confirms the payable amount.

Existing product options remain in storage for historical orders. With the backend environment loaded, run `python -m sweetcommerce.catalogue.convert_legacy --dry-run` from `backend/` to inspect old multi-offering products. After backing up the database, `--apply` converts eligible drafts into separate products, copies their photos, and archives the originals without deleting historical identifiers. Previously published products require a separate capacity/cart review and are not converted automatically. Migrations 11 and 12 must be applied first. See [implementation notes](output/SD/shared-catalogue-catering-implementation.md).

### Processes

Run the following modules from `backend/` with the project Python environment. Supply settings through the process environment.

| Process | Module | Database role |
| --- | --- | --- |
| Migrations | `python -m sweetcommerce.migrate` | `SWEETCOMMERCE_MIGRATION_DATABASE_URL` |
| API | `python -m sweetcommerce` | `DATABASE_URL` |
| Worker | `python -m sweetcommerce.worker` | `SWEETCOMMERCE_WORKER_DATABASE_URL` |

Set `SWEETCOMMERCE_ORIGIN` on FastAPI to the browser-facing origin and `SWEETCOMMERCE_API_ORIGIN` on Next.js to the private API origin. The API defaults to port 8000 on loopback. The API and worker have separate database roles. The existing `npm run worker` command launches the Python worker. Set `SWEETCOMMERCE_WORKER_MODE` to `timers` or `notices` to run those workloads separately. The default runs both.

## Read application logs

Run **SweetCommerce Persistent** in IntelliJ as usual. The launcher gives the web server, Python API and worker a shared run ID. Each process writes readable UTF-8 files under `logs/<run-id>/<service>-<pid>-<nonce>/`:

- `application.log`: normal operations, warnings and errors.
- `error.log`: errors only, with the same event ID as the matching application entry.
- `.1`, `.2` and `.3`: older files retained after size-based rotation.

Open these files in IntelliJ or follow the latest API log from the repository's PowerShell terminal:

```powershell
$logRun = Get-ChildItem -LiteralPath .\logs -Directory | Sort-Object LastWriteTime -Descending | Select-Object -First 1
$apiLog = Get-ChildItem -LiteralPath $logRun.FullName -Directory -Filter 'api-*' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
Get-Content -LiteralPath (Join-Path $apiLog.FullName 'application.log') -Tail 50 -Wait
```

Press **Ctrl+C** to stop following the file. A `trace_id` connects the web and Python steps for one request; a `span_id` identifies one step, and `parent_span_id` identifies its caller. `request_id` still matches the existing error response and `X-Request-Id` header. `X-Trace-Id` is also returned. Background work has its own trace plus `work_id` and `attempt_id`. A trace viewer or external collector is not required to read these files.

To find all entries for a trace or request, replace the example value below:

```powershell
$diagnosticId = 'paste-trace-or-request-id-here'
Get-ChildItem -LiteralPath .\logs -Recurse -File -Filter '*.log*' |
  Select-String -SimpleMatch $diagnosticId -Context 0,3
```

Logs omit passwords, verification codes, session cookies, request bodies, SQL, database connection strings and raw exception messages. They do not contain an `outcome` field: event names, status and reason codes describe the result. Files are Git-ignored and are not available through the website. Logging is operational evidence; PostgreSQL remains the source of truth for orders, payments and audit records.

Backend operation entries also identify actions such as `identity.password_sign_in`, `order.submit_order`, `settlement.confirm_receipt`, `refunds.record_refund` and `invoices.download`, with elapsed time and their own child span. Search by `operation=` to find an action. Completed, replayed, rejected and failed calls have distinct event names; method arguments and returned objects are never logged. Invoice template publication and PDF preparation have dedicated entries. DEBUG adds operation starts, routine reads and database acquisition/transaction timing; database waits or successful transactions taking at least one second produce warnings at the default level.

Set `SWEETCOMMERCE_LOG_DIR` to change the directory, or `SWEETCOMMERCE_LOG_LEVEL=DEBUG` temporarily for more diagnostics. The default level is INFO. Each file rotates at 5 MiB with three backups. See the [logging design](output/SD/SD-SweetCommerce-logging.md) for retention, tracing boundaries, configuration and verification evidence.

### Add logging to backend code

Import the shared `LogUtil` class and `LogLevel` enum from `sweetcommerce.log`:

```python
from sweetcommerce.log import LogUtil, LogLevel

@LogUtil.operation("order.submit_order", level=LogLevel.INFO)
def submit_order(self, actor, input_data, context):
    # Business logic only; logging wraps this call.
    ...
```

The feature defaults to `order` and the completion level to `LogLevel.INFO`, so both can be omitted. Use `LogLevel.DEBUG` for routine reads. The shared implementation handles timing, trace/span IDs, safe errors and file writing. For explicit events, use `LogUtil.info(event, fixed_message)`, `LogUtil.error(event, fixed_message, error=exception)` or `LogUtil.log(event, fixed_message, level=LogLevel.WARNING)`. The enum defines DEBUG, INFO, WARNING, ERROR and CRITICAL; ERROR and CRITICAL are copied to `error.log`. Use `LogUtil.mark_replay()` when returning an existing command receipt. Never pass customer payloads or credentials. Runtime startup alone calls `LogUtil.configure`; do not create loggers or file handlers in each service. Internal implementation remains in `backend/sweetcommerce/diagnostics/`. Environment settings still use strings such as `SWEETCOMMERCE_LOG_LEVEL=INFO`.

## Deploy with shared state

For a test site with a separate PostgreSQL database and customer and merchant sign-in, follow the [Vercel and Neon deployment guide](deploy/vercel/README.md). Use fictional accounts and test orders only.

Use the same release, public origin, identity key and configuration across API instances. Use the same PostgreSQL database and private object namespace across machines. Apply all migrations once with the migration role before releasing the compatible web, API and workers. Check the private FastAPI `/internal/live` and `/internal/ready` endpoints. Keep FastAPI on a private network behind Next.js. The default Python entry point binds to loopback. An internal deployment can launch the ASGI factory `sweetcommerce.api:create_app` through its process supervisor.

| Setting | Use |
| --- | --- |
| `SWEETCOMMERCE_IDENTITY_KEY`, `SWEETCOMMERCE_DB_POOL` | Shared base64url-encoded 32-byte identity key and API connections per process. Budget database connections across all replicas. |
| `SWEETCOMMERCE_OTP_GATEWAY_URL`, `SWEETCOMMERCE_OTP_GATEWAY_BEARER` | HTTPS OTP gateway. Accept the approved destination, code, role and purpose with HTTP 202. |
| `SWEETCOMMERCE_OBJECT_GATEWAY_URL`, `SWEETCOMMERCE_OBJECT_GATEWAY_BEARER`, `SWEETCOMMERCE_OBJECT_KEY` | Shared HTTPS private object namespace. Support atomic create with `If-None-Match: *`, read and delete. Use the same 32-byte base64url key across replicas. Existing files use the original derived key and envelope. |
| `SWEETCOMMERCE_NOTICE_ENDPOINT`, `SWEETCOMMERCE_NOTICE_BEARER`, `SWEETCOMMERCE_NOTICE_FALLBACK_CHANNELS` | HTTPS notice gateway. Receive the selected channel, approved template data and idempotency key. Return `DELIVERED` or `FAILED` and set `retryable` only for safe retries. Unknown sends require merchant reconciliation. Configure approved SMS or email fallback separately. |
| `SWEETCOMMERCE_TERMS_VERSION`, `SWEETCOMMERCE_TERMS_TEXT`, `SWEETCOMMERCE_PICKUP_DISPLAY`, `SWEETCOMMERCE_DUITNOW_QR_URL`, `SWEETCOMMERCE_WHATSAPP_URL` | Merchant-confirmed customer terms, pickup details, payment QR and support contact. |

For recovery, restore PostgreSQL and the corresponding private object namespace together in isolation. Reconcile active windows and holds, posted receipts, reserved refunds and ambiguous notices before reopening writes. Authorized operators can pipe up to 25 approved inventory candidates into `python -m sweetcommerce.proofs.reconcile`. It rechecks references before deleting an unlinked object. Production gateway enrollment, real merchant data and payment verification, retention policy and commercial acceptance require owner sign-off.

## Verify the migration

```sh
npm run check
npm run build
node_modules/.bin/tsx scripts/test-python.ts
node_modules/.bin/tsx scripts/test-web-python.ts
openspec validate --all --strict
```

The TypeScript tests retain the pre-migration baseline in `tests/legacy-backend/` and cover the frontend. This historical implementation is used exclusively by tests to verify existing data and behavior across the Python migration. The Python tests exercise both increments, the worker and provider boundaries on an isolated PostgreSQL 16 instance. The web bridge test starts the built Next.js app, FastAPI and the Python worker against data written by the previous runtime. The boundary check scans the frontend to prevent imports of test code, launchers, backend code or PostgreSQL drivers.
