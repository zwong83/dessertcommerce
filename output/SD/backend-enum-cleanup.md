# Backend enum and constant cleanup

Date: 2026-12-15. Mode: behavior-preserving refactoring, requested by the repository owner.
Baseline: `4761ef339b10f6fdaae692f6f5e8b413fd279def` on `main`.
Consumer: SweetCommerce backend maintainers.

## Scope and ownership

All 112 existing Python source files under `backend/sweetcommerce` were scanned for repeated literals, enums, limits and error codes. The resulting change updates 68 existing source files and adds 14 source files. Tests, SQL migrations and API contracts remain the behavior baseline; this is not a new business feature.

| Authoritative definition | Owner and consumers |
| --- | --- |
| `sweetcommerce.enums.identity` | Identity: roles, authentication purposes and password actions |
| `sweetcommerce.enums.catalogue` | Catalogue: product publication states |
| `sweetcommerce.enums.capacity` | Capacity: fulfilment methods |
| `sweetcommerce.enums.order` | Ordering and fulfilment: payment methods and order states |
| `sweetcommerce.enums.events` | Catering: event lifecycle states |
| `sweetcommerce.enums.settlement` | Payments: charge categories and charge states |
| `sweetcommerce.enums.refunds` | Refunds: reservation states and reconciliation decisions |
| `sweetcommerce.enums.notices` | Notifications: channels and provider delivery outcomes |
| `sweetcommerce.enums.work` | Durable work kinds/states and merchant work-queue item kinds, kept as separate enums |
| `sweetcommerce.enums.invoices` | Invoicing: booking and extras invoice kinds |
| `sweetcommerce.enums.problems` | API errors: existing machine-readable problem codes |
| `sweetcommerce.constants` | Shared money, JavaScript-safe integer, pagination and cart quantity boundaries |
| `sweetcommerce.diagnostics.constants` | Logging: rotation, queue, retention and slow-database thresholds |
| `sweetcommerce.diagnostics.levels` | Existing log levels, still exposed through `sweetcommerce.log` |

Consumers use enum members instead of repeating strings, for example:

```python
from sweetcommerce.enums.identity import Role
from sweetcommerce.enums.settlement import ChargeCategory
from sweetcommerce.constants import MoneyLimits

require_role(actor, Role.ADMIN)
if charge["category"] == ChargeCategory.EVENT_DEPOSIT:
    ...
if not 1 <= amount <= MoneyLimits.MAX_MINOR:
    raise validation("Enter a positive verified amount in sen.")
```

`StrEnum` retains the existing string values, including casing. `HTTPStatus` supplies standard HTTP integer codes; there is no custom duplicate HTTP enum. Existing imports such as `sweetcommerce.order.domain.OrderStatus` remain compatibility exports of the same enum type.

Do not instantiate constant classes. Their names group related values; `Final` expresses their intended immutability to type checkers, rather than imposing runtime mutation protection.

## Clean-code workflow outcomes

1. **Behavior baseline:** existing domain rules, migrations, OpenAPI contracts and the 265-test backend suite govern the refactor. Public values, messages, JSON field names, transitions, request digests, SQL statements and transaction order must stay unchanged.
2. **Responsibilities:** each capability owns its vocabulary in a small enum module. Common numeric limits describe their units/purpose. Feature-specific limits already named in domain modules remain there.
3. **SOLID/coupling:** extracting value definitions avoids importing another capability's eager package initializer just to access a role or state. No service hierarchy, generic repository or new dependency-injection mechanism is introduced.
4. **Simplest design:** use Python `StrEnum`, standard-library `HTTPStatus`, and small constant namespaces. Keep order, event, charge and work states distinct even when their string values overlap.
5. **Refactoring:** update authorization callers, error construction, state comparisons, transition arguments, projections, payment/refund logic, invoice kinds, delivery results, worker dispatch, shared validation bounds and diagnostic defaults.
6. **Documentation:** this decision record explains ownership, compatibility and exclusions. Existing comments about transactions, privacy and idempotency remain. No generated commentary was added to each enum use.
7. **Verification:** see the validation record below. The source comparison resolves enums/constants back to their values and checks normalized Python syntax against the baseline, separately from runtime tests.

## Layering review outcomes

1. **Classification:** focused refactoring of shared value definitions and their callers.
2. **Invariants/ownership:** feature services continue to own authorization, transactions and state transitions. PostgreSQL constraints remain authoritative at persistence boundaries.
3. **Model:** retain feature modules with interface, application, domain and infrastructure files. A narrow dependency-free enum package is preferable to loading service packages for constants or rewriting every feature initializer.
4. **Dependencies:** callers may import `enums.*`; enum modules may import only standard-library value-definition facilities. They must not import API, database, service, provider or runtime modules. Constant namespaces follow the same rule. Compatibility domain modules re-export the existing public types.
5. **Contracts/mapping:** enum values retain exact persisted/wire strings; `HTTPStatus` retains integer codes. No DTO or persistence-model redesign. Existing feature dependencies outside this value-definition boundary are not represented as fully decoupled by this change.
6. **Flows/composition:** request validation, role checks, service calls, transaction execution, response projection and logging retain their original execution order. API/worker composition roots and transaction owners are unchanged.
7. **Enforcement:** fresh-process import coverage ensures enum imports cannot initialize application/database modules; compatibility tests verify domain exports and JSON/PostgreSQL parameter adaptation.
8. **Review:** the new value package has narrow responsibilities and no service dependency cycle. Adapter, security, transaction and failure ownership are unchanged. New ports/deployment design are not applicable; existing broader architecture concerns are outside this refactor.

References applied: `clean-code-standard/SKILL.md`; `backend-layered-architecture-standard/SKILL.md` and its architecture-selection, feature-modular and review-checklist references.

## Deliberate exclusions

- SQL statements and migrations retain explicit persisted values. Future business-value changes require coordinated schema/API changes; changing an enum alone is not a migration.
- JSON keys, route paths, provider protocol values, operation names, regular expressions and customer-facing messages are not indiscriminately turned into constants.
- Distinct concepts are not merged solely because they share a literal. For example, a resource-window booking, event booking and quote status are separate concepts; a worker batch size is not a pagination limit.
- Existing named feature constants, such as OTP windows, username-change intervals, upload size limits and event lead-time policies, remain with their owners.
- Database/business delivery outcomes remain intact. The existing decision to omit an `outcome` field from operational logs remains intact.

## Validation record

- Initial backend regression run: 265 passed.
- Final backend run including three new compatibility tests: **268 passed** in 146.64 seconds. One existing FastAPI/OpenTelemetry dependency deprecation warning remains; no test failures.
- Web-to-Python bridge using the existing production frontend build and isolated PostgreSQL: passed standard order/payment/fulfilment, catering quote/deposit/booking, issued PDF download, session/logout, shared trace correlation, worker spans and private-data assertions.
- `npm run contract:check`: passed; no generated contract changes.
- Normalized syntax comparison: no behavioral-expression changes across the 68 modified existing source files after resolving enum/constant references. Existing import bindings are preserved, allowing the documented enum relocation.
- `git diff --check`: passed.

Verification uses isolated test data. No production/local persistent customer database was migrated or edited for this cleanup.

## Follow-up: code and description metadata

The owner requested a `code` and `description` for every backend enum while retaining `StrEnum` compatibility. All 20 application enum classes (123 members), including `LogLevel`, now inherit `DescribedStrEnum` from `sweetcommerce.enums.base`. Standard-library `HTTPStatus` is unchanged.

```python
class OrderStatus(DescribedStrEnum):
    COMPLETED = ("COMPLETED", "Order completed")

status = OrderStatus.COMPLETED
status.code         # "COMPLETED"
status.description  # "Order completed"
status.value        # "COMPLETED"
OrderStatus("COMPLETED") is status  # True
```

`DescribedStrEnum` inherits Python's `StrEnum`. Its constructor uses the code as both the underlying string and `_value_`; the description is separate metadata. Public `code` and `description` properties are read-only. JSON and PostgreSQL adaptation still use only the code. Descriptions do not replace existing user-facing messages, authorize transitions or alter logging severity. Existing imports and code-based lookups remain valid.

Clean-code workflow outcomes for this follow-up:

1. **Behavior:** additive enum metadata only; all existing codes, casing, names, string comparisons, serialization and database adaptation remain compatible. Baseline was the previous 268-test run.
2. **Responsibilities:** the dependency-free base owns construction and metadata access. Each feature enum owns its descriptions; `LogLevel` retains its own severity and parsing behavior.
3. **SOLID:** one shared constructor removes identical implementation from 20 enum classes. The base remains a substitutable `StrEnum` and imports only `enum` and `typing`.
4. **Pattern:** a small member-free enum base provides the common behavior. No metaclass, registry or separate description lookup service is needed.
5. **Implementation:** every existing declaration becomes an explicit `(code, description)` pair. No business caller, API schema, SQL migration or persisted code is changed by this follow-up.
6. **Documentation:** the base documents that only the code is serialized; this record provides usage and ownership. Descriptions explain members without redefining business rules.
7. **Verification:** the pre-change codes are captured in `backend/tests/fixtures/enum_codes.json`. Tests cover every enum/member, JSON/FastAPI encoding, PostgreSQL text arrays and JSONB, lookups, hashing, pickling, read-only public metadata, old imports and isolated import boundaries. **271 backend tests passed** in 145.15 seconds, with the existing FastAPI/OpenTelemetry dependency deprecation warning. The web-to-Python order/payment/catering/PDF/logging journeys, contract check and whitespace check also passed after this follow-up.
