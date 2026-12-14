# SweetCommerce readable logging and tracing

13 December 2026 · Implemented and locally verified for IntelliJ / SweetCommerce Persistent · Baseline `d29b9c6`.

Owner: project maintainer. The diagnostics specialist and log-trace-standard informed the design. This increment adds operational files and real OpenTelemetry spans; it does not change payment, authorization, retry or database audit rules. The user explicitly excluded an `outcome` log field.

## 1. Investigation needs and boundaries

```mermaid
flowchart LR
  B[Browser] --> W[Next.js web server]
  W --> A[Python API]
  A --> D[(PostgreSQL)]
  D --> J[Python worker]
  W -. web logs .-> L[Readable files per run and process]
  A -. API logs .-> L
  J -. worker logs .-> L
  P[IntelliJ launcher] -. lifecycle logs .-> L
```

The files answer which operation failed, when, which service owned the failure, how long it took and which related request or worker attempt to inspect. They supplement canonical PostgreSQL state and transactional `audit_event` records. A successful HTTP response is not a separate proof of a business commit.

The affected runtime is Next.js/Node, FastAPI/Python 3.12, Psycopg and the durable Python worker. No collector or external trace viewer is required. OpenTelemetry SDK providers create real spans in each language. No span exporter is enabled; exported trace storage and browser JavaScript error reporting are outside this increment.

## 2. Event contract

| Field | Meaning |
| --- | --- |
| Timestamp and level | Explicit timezone; Python uses the shared LogLevel enum: DEBUG, INFO, WARNING, ERROR and CRITICAL. Node warning entries use WARN. Durations use monotonic clocks. |
| `event_id` | One emitted log event. An error copied to both files retains the same event ID. |
| `run_id` | One launcher execution, shared by its child services. |
| `service`, `process_id`, `release`, `environment` | Process identity and runtime context. Unknown release information must not be presented as a verified Git revision. |
| Event, `feature`, `operation` | Stable code-owned names. Messages describe the operation in readable language. |
| `trace_id` | 32 lowercase hexadecimal characters from an active OpenTelemetry span context. |
| `span_id`, `parent_span_id` | 16 lowercase hexadecimal characters identifying this step and its caller. A root span has no parent. |
| `request_id` | Existing API-generated public UUID, still returned as `X-Request-Id` and `Problem.requestId`. |
| `web_request_id`, `upstream_request_id` | Web ingress ID and the API response ID used to connect web failures and API responses. |
| `work_id`, `attempt_id`, `attempt_no` | Durable work and one processing attempt. These are not HTTP request IDs. |
| `method`, `route`, `status`, `duration_ms` | Safe HTTP method, route template, status and elapsed time. Dynamic path values and query strings are excluded. |
| `error_code`, `error_type`, `reason_code`, `dependency` | Safe classification of a failure, using existing public Problem codes where applicable. |

There is **no `outcome` field**. Event names, status and reason/error codes already describe the result. Business variables and API contracts that use the word outcome retain their original behavior.

Only allowlisted, bounded scalar attributes reach the queue. Never log passwords, OTPs, cookies, authorization headers, setup links, request/response bodies, contact details, raw URLs, SQL, SQL parameters, database connection strings or arbitrary exception messages. Python exception diagnostics contain safe exception types and up to twelve filename/function/line frames, without directories, source snippets or locals. Node transport failures use controlled type/reason categories. Sanitization applies before writing files or fallback output, including DEBUG.

INFO covers ordinary HTTP completions and meaningful worker attempts. Authentication/access denials and throttling use warning classification. Dependency failures and unexpected defects use ERROR at their owning boundary. API responses that already describe a failure are linked by the web bridge without copying the backend exception. Idle worker polls do not generate INFO records.

## 3. Trace and correlation contract

```mermaid
sequenceDiagram
  participant B as Browser
  participant W as Web
  participant A as API
  participant D as Database
  B->>W: Request
  W->>W: New trace T and server span W
  W->>W: Child backend-client span C
  W->>A: W3C traceparent(T,C)
  A->>A: Server span A, parent C; new public request ID
  A->>D: Child database span D
  A-->>W: X-Request-Id and X-Trace-Id T
  W-->>B: Preserve response and correlation headers
```

The web API ingress deliberately starts a fresh trace and ignores browser-supplied trace context. The server-to-server bridge propagates `traceparent`; Python extracts valid W3C context from that private boundary. Keep FastAPI private as already required by deployment instructions. Trace headers convey diagnostic correlation, never permission or identity. Do not propagate baggage or user-supplied arbitrary attributes.

Python context variables and Node AsyncLocalStorage keep concurrent requests isolated. Real SDK spans cover web ingress, backend HTTP calls, Python request execution, database boundaries and meaningful worker attempts. The web client/server and Python server use separate span IDs within the same trace. Streaming operations finish when their body completes, fails or is cancelled, rather than at response headers alone.

Local spans are recorded without an external exporter. Automatic raw exception recording is disabled. Spans have controlled names and safe attributes; no SQL or payload instrumentation is enabled. Logs remain useful outside a span, such as at startup: missing trace/span fields are omitted rather than invented.

Background attempts start independent traces and carry durable work/attempt IDs. A `work.enqueued` event records the inserted work ID only after its owning transaction commits, so the originating request and later attempt can be joined by that ID. A rolled-back or deduplicated insert does not emit enqueue success. A bounded list of staged events is verified with an ID-only read after commit, in a separate transaction on the same connection, to exclude rolled-back savepoints. Verification failure rolls back that diagnostic read, emits a safe fallback warning and preserves the successful business command. This adds one read per staged enqueue while logging is enabled, with no retries. This increment does not persist an originating HTTP trace in the work table. Do not claim that an asynchronous worker attempt is a child of the original customer request. Likewise, a historical audit request ID populated from a work ID is not an HTTP request ID. Missing/expired enqueue logs and historical work may have no originating request link. Durable asynchronous parent/link persistence can be added separately if needed.

SSR backend reads receive traced client calls; the file logger does not claim to capture every Next.js rendering span or every browser action. An API transport failure uses the web request ID in the existing public Problem envelope. Response bodies, status semantics, retries and transactional audits retain their existing contracts. `X-Trace-Id` is additive.

## 4. Files, lifecycle and configuration

```text
logs/
  <run-id>/
    launcher-<pid>-<nonce>/
      application.log
      error.log
    web-<pid>-<nonce>/
      application.log
      error.log
    api-<pid>-<nonce>/
      application.log
      application.log.1
      error.log
    worker-<pid>-<nonce>/
      application.log
      error.log
```

The launcher passes an absolute directory and one run ID to its children. Separate process directories and random nonces prevent shared-file rotation and PID reuse collisions. Logs are outside `frontend/public` and ignored by Git. Standalone processes generate their own run identity when one is not supplied.

Each process queues sanitized events to a single writer. `application.log` contains events at or above the configured level; `error.log` contains the same ERROR event, including its original timestamp/event ID. File failures are nonfatal and have a bounded, rate-limited safe stderr fallback. Arbitrary child stdout/stderr is not copied to files: merchant setup prints a private link and framework output is not an approved event schema.

Defaults are 5 MiB per file and three numbered backups. Queues hold at most 2,048 events per process; fields, messages and stack lengths bound individual records. Queue overflow drops records and issues a rate-limited fallback warning. Node graceful close waits up to two seconds; Python close waits up to five seconds. Abrupt termination can lose queued records. These files are not a durable transaction journal. Rotation and queue limits are implementation defaults, not additional environment settings.

| Setting | Purpose |
| --- | --- |
| `SWEETCOMMERCE_LOG_DIR` | File root; launcher defaults to the repository's `logs` directory and resolves it absolutely. |
| `SWEETCOMMERCE_RUN_ID` | Shared launcher-run identity; standalone processes generate one if missing. |
| `SWEETCOMMERCE_LOG_LEVEL` | INFO by default; DEBUG temporarily adds detailed boundaries. |
| `SWEETCOMMERCE_RELEASE` | Optional controlled release identifier. |
| `SWEETCOMMERCE_ENV` | Runtime environment classification. |

Python's background log writer checks retention at startup and every sixty seconds. Retention targets seven days, ten inactive runs and a soft 256 MiB total across owned runs. Cleanup only considers directories marked `.sweetcommerce-run` and excludes any run with an `.active` process marker. Crashed markers are retained conservatively rather than risking deletion of a live process's files. Thus neither retention nor the total target is a strict disk quota: active runs, crash markers and failed deletion can exceed it. Node-only sessions have no periodic cleanup until a Python service starts. Per-process rotation still bounds that process's files.

Files inherit the directory's filesystem permissions; this increment does not rewrite Windows ACLs or configure POSIX access policies. Restrict the log directory to the local operator and authorized administrators if the machine is shared. No log-download endpoint is added. Production access, centralized collection and retention require deployment-specific configuration.

## 5. Investigation guide

Open `logs` in IntelliJ. Start with an error response's request ID or its `X-Trace-Id` response header, then search all service files, including rotations.

```powershell
$diagnosticId = 'paste-request-or-trace-id-here'
Get-ChildItem -LiteralPath .\logs -Recurse -File -Filter '*.log*' |
  Select-String -SimpleMatch $diagnosticId -Context 0,3

$logRun = Get-ChildItem -LiteralPath .\logs -Directory | Sort-Object LastWriteTime -Descending | Select-Object -First 1
$apiLog = Get-ChildItem -LiteralPath $logRun.FullName -Directory -Filter 'api-*' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
Get-Content -LiteralPath (Join-Path $apiLog.FullName 'application.log') -Tail 50 -Wait
```

Ctrl+C ends live following. Use the matching run/time for an old incident, not necessarily the latest run. Follow `parent_span_id` to the matching caller `span_id`; use `work_id` for background attempts. Investigate canonical database state before retrying a payment or an ambiguous notification. Logging does not introduce retries or resends.

The files in [logging-examples](logging-examples/) are synthetic format illustrations, not actual customer incidents.

### Additional backend coverage

The public backend logging interface is `LogUtil` in `backend/sweetcommerce/log.py`, with `LogLevel` re-exported from `diagnostics/levels.py`. Nineteen application/runtime modules use the utility class rather than diagnostics implementation functions. Service decorators use `@LogUtil.operation("feature.action")`: the feature defaults to the name prefix and `LogLevel.INFO` remains the default completion level. Explicit events use `LogUtil.log(..., level=LogLevel.ERROR)` or the debug/info/warning/error/critical convenience methods. Configuration, tracing, replay and post-commit helpers are also available on the class. The same enum drives filtering and error-file routing inside the writer, replacing duplicate numeric level mappings. String environment configuration and earlier functional imports remain compatible. Runtime file handlers, queues, privacy filtering and tracing stay in `diagnostics/`; the class creates no second logger or handler. The HTTP middleware adapter remains an internal integration import.

Clean-code refactor record (14 December 2026): (1) preserve existing events, levels, privacy and lifecycle behavior; (2) give business code one import interface and retain writer ownership; (3) reduce coupling without new inheritance or state; (4) use a small re-export facade, reusing the existing implementation; (5) simplify 19 imports and 53 decorators without changing operation identifiers; (6) document usage in `log.py` and README; (7) 43 focused Python tests and the real web/Python/PostgreSQL order/payment/catering/invoice bridge passed, including trace/replay/privacy assertions. `git diff --check` passed. The operation test now exercises inferred feature/INFO behavior through the public interface. Synthetic verification files are in `logs/bridge-514847fd-e174-4a28-9478-4645a2b1e66d/`.

Owner clarification implemented on 14 December 2026: (1) require a reusable utility class and enum levels; (2) `LogUtil` owns the business-facing API while the existing writer owns storage; (3) one severity definition drives filtering/routing, with no per-service handlers; (4) a stateless utility class delegates to the existing implementation without a new logging engine; (5) migrate all 19 logging consumers and all 53 operation decorators to the class, and replace backend level literals with `LogLevel`; (6) update the public docstring, README and this contract; (7) 46 focused tests and the complete web/Python/PostgreSQL order/payment/catering/invoice bridge passed. Tests cover all five enum levels, identical ERROR/CRITICAL copies, configured filtering, legacy string compatibility, context propagation and privacy. `git diff --check` passed. Actual synthetic logs: `logs/bridge-738e79dd-13b6-46fb-bab8-aa7aa700224c/`.

The backend now has 53 explicitly decorated service boundaries using `diagnostics/operations.py`. Each call creates a real child span, records duration and uses a fixed operation name. No argument or return-value inspection is performed.

| Area | Logged operations |
| --- | --- |
| Identity | OTP start/verify, customer registration/login, merchant setup/login, profile edit, password change and logout. No credentials, contact values or setup tokens are logged. |
| Catalogue and cart | Product creation/update/photo upload and cart quantity changes. Catalogue listings and image reads complete at DEBUG. |
| Orders and fulfilment | Checkout review/submission/recovery, delivery fee actions, cancellation, order transitions, rescheduling and delivery adjustments. |
| Catering | Request, quote, acceptance, cancellation, booking transitions and rescheduling. |
| Payments | Proof submission/read/reconciliation, receipt confirmation, proof rejection, settlement cases and refund actions. |
| Invoices | Template save/publication, issue request and PDF preparation. Preview is DEBUG; dedicated `invoice.template.saved`, `invoice.template.published` and `invoice.pdf.prepared` events distinguish draft/publication and rendered/cached PDF paths. |
| Operations | Capacity configuration, operating-policy changes, report generation and notice follow-up. Availability, capacity previews and calendar reads complete at DEBUG. Existing worker-attempt logging remains in place. |

`business.operation.started` is DEBUG. Completed calls use INFO for actions and selected expensive reads, DEBUG for routine reads. Receipt replays in shared commands, cart, catalogue and invoice issue requests emit `business.operation.replayed`. A completed service call means the method returned successfully; it does not assert that a new purchase/payment occurred. PDF preparation is distinct from the HTTP middleware's streamed-response completion.

Expected Problems emit `business.operation.rejected` at WARNING with safe code/status. Other failures emit `business.operation.failed`: WARNING when the HTTP owner will record the final ERROR/stack, ERROR with safe stack for standalone calls. Exceptions are re-raised unchanged. Failed calls never emit completion. This avoids repeating the same detailed stack at the service and HTTP boundaries.

Database acquisition and transaction completion now carry durations. Normal timings and failed transaction summaries are DEBUG. Acquiring a connection or successfully completing a transaction takes WARNING severity at 1,000 ms or longer; connection-acquisition failures also warn. No SQL/parameters or connection strings are emitted. Idle worker polling still has no active span and produces no routine database log entries.

Additional seven-step record: (1) identify missing business-action timelines; (2) inspect service/transaction/replay boundaries; (3) retain the existing safe schema and no-outcome decision; (4) add real child spans around named service calls; (5) preserve request context and isolate replay state per call; (6) implement explicit decorators, replay markers and database/invoice events; (7) verify privacy, original results/exceptions, concurrent replay isolation, database timing and actual business flows. Executed results are recorded below.

Backend expansion verification: the full Python suite passed **261 tests**. The final operation-focused run passed **six tests**, including an additional deterministic slow-database check added after the full suite collected tests. The initial combined diagnostics regression passed 14 tests. The actual web/Python/PostgreSQL bridge passed again, now asserting operation timing for order submission, receipt confirmation, catering requests and invoice downloads, distinct replay events and PDF-preparation events. Generated synthetic logs are under `logs/bridge-cad4339e-d645-46bd-b559-c8b04b98b7cc/`. `git diff --check` passed. The existing FastAPI OpenTelemetry deprecation warning remains unrelated to these service-boundary changes.

## 6. Verification and workflow record

Executed on 13 December 2026:

| Check | Observed result |
| --- | --- |
| `npm.cmd run check` | Contract generation check, TypeScript and 114 tests passed, including seven new Node diagnostics tests. |
| Production build | Passed in an isolated `.cache/catering-build` copy of the current frontend, avoiding interference with the development server. |
| Python full suite | 254 tests passed. |
| Python final focused regression | 53 tests passed after the final refinements: diagnostics, post-commit work correlation, API, worker, notices and expiry. |
| Actual Next.js → Python → PostgreSQL bridge | `scripts/test-web-python.ts` passed normal ordering/payment proof/receipt/fulfilment, catering quote/deposit/invoice PDF and logout with isolated PostgreSQL fixtures. |
| Trace and privacy assertions inside the bridge | Three concurrent requests had distinct traces; each API server span's parent matched its web client span. Public request IDs and trace headers matched log entries. Real worker attempts and committed enqueue events had work IDs and real spans. Query canaries, session tokens, contact numbers and identity secrets were absent; no outcome field was emitted. |
| Startup failure checks | Deliberately invalid launcher and API settings produced safe error files. The same error appeared in application/error files, and graceful close removed active markers. |
| `git diff --check` | Passed. |

Node tests cover asynchronous queue/failure handling, rotation, mirrored errors, safe fields, concurrent SDK context, streaming completion/cancellation/failure and browser trace spoofing. Python tests cover safe stack rendering, real parent-child spans, streamed responses, queue saturation/drain, sink failure, conservative retention and invalid startup. Database tests cover committed enqueue, deduplication, outer/savepoint rollback, and a failed diagnostic SELECT that preserves both committed work and a usable pooled connection.

Actual integration files were generated under `logs/bridge-edf00a54-5d20-4e2a-b73a-99a50f90dda4/`; intentional startup-failure examples are under `logs/logging-startup-check/`. Both directories are Git-ignored local evidence and contain synthetic test activity. No real customer database was modified by verification. Existing processes must restart to load the new backend entrypoint; the next IntelliJ **SweetCommerce Persistent** Run automatically shares run metadata and creates these files.

Remaining limits: no external exporter or browser error collector; no persisted asynchronous trace parent; conservative crash-marker retention and soft storage budget; filesystem permissions inherited from the host. Process crashes and queue overflow can lose diagnostic records. The tests simulate file/sink failure rather than physically exhausting the host disk. No GUI automation of IntelliJ was required or performed for this logging change.

| Skill step | Outcome |
| --- | --- |
| 1. Investigation needs | Readable local files, request-to-error tracing and worker-attempt diagnosis. |
| 2. Boundaries | Web, API, DB, worker and launcher inspected; audit records remain separate. |
| 3. Logging contract | Allowlisted fields, safe stacks, event ownership and per-process routing; no outcome field. |
| 4. Tracing contract | Real SDK spans, safe controlled attributes, private W3C propagation, no collector/exporter. |
| 5. Context and compatibility | Public request IDs retained, trace header additive, concurrent context isolated; asynchronous-origin persistence explicitly outside this increment. |
| 6. Implementation | Complete: `backend/sweetcommerce/diagnostics/`, `frontend/server/diagnostics/`, HTTP/DB/work integration and `scripts/logging-runtime.ts`; locked SDK dependencies, launcher setup, README and Git ignore updated. |
| 7. Verification | Complete for the local scope: checks and concrete trace/file evidence above. Independent diagnostics review found no outstanding high-severity blockers; its run-ID validation concern was fixed. Deployment limits remain explicit. |

References: [Python manual instrumentation](https://opentelemetry.io/docs/languages/python/instrumentation/), [JavaScript manual instrumentation](https://opentelemetry.io/docs/languages/js/instrumentation/), [Python W3C propagation](https://opentelemetry.io/docs/languages/python/propagation/), [Python logging handlers](https://docs.python.org/3.12/library/logging.handlers.html). The accepted API uses string Problem codes; this change preserves that convention.
