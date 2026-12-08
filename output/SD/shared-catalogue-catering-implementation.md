# Shared catalogue and catering

Source: user request, 29 November 2026. Implementation owner: current Codex task.

## Accepted behavior

- Catering includes dessert table services. Customer and merchant navigation use Catering; existing event URLs and stored identifiers remain compatible.
- Shop and catering selections use the same published catalogue. Normal order quantities start at 1. Catering quantities start at each product's configurable minimum, initially 20.
- Add products has four stages: category, product basics, review, completion. Multiple products share the selected category. Step buttons navigate backwards only. Final actions save drafts or publish, with explicit progress and failure feedback.
- Product basics are name, one price, optional description, photo, and an Include in catering switch enabled by default. The catering minimum appears only when included. The desktop entry uses 30% photo / 70% details, with the photo ending at Description's bottom and catering spanning the full width below. Operational preparation times remain available in editing. Variant management is removed from the product interface.
- Existing categories are searchable and merchants can enter a new category. Draft products stay hidden from customers.
- Catalogue filtering retains search, category, status and sorting. The result count beside Your products shows filtered / total products; photo filters and summary cards are removed.

## API and compatibility decisions

1. Existing customer/merchant HTTP operations, roles, CSRF, request limits and versioned writes remain in use. No new public operation is required.
2. Product adds description, cateringMinQuantity, cateringEnabled, unitMinor and prepMinutes. Nullable price represents an unpriced draft or an ambiguous legacy product, never a free product assumption. Catering inclusion defaults to true (including existing products); opting out hides the minimum input, preserves its saved value, excludes the product from the catering picker and rejects new catering submissions for it. Normal orders and existing catering snapshots are unaffected. Migration 12 persists the option.
3. Flat product updates coexist with the old variants payload for older callers. Internal SKU identities stay intact for cart and historical order references. Existing multi-offering products require a safe, repeatable conversion which creates separate products and copies photos before retiring the source.
4. Catering request input accepts optional catalogueItems (at most 100 unique product IDs, quantities 1–999). The server checks current publication, price and catering minimum and adds immutable name, price and minimum snapshots to the read model.
5. Catering selection totals are estimates. Merchant quotations and the existing deposit/balance/invoice workflow determine payable totals. Custom catering requests without item selections remain supported.
6. Idempotency hashes use normalized user input. Durable replay is checked before current catalogue validation, so later price/minimum changes do not invalidate a successful submission replay.
7. Batch creation saves all draft details/photos before publication. Per-product command keys and progress persist through retries within the wizard. Publication is not an atomic batch transaction: partial outcomes must be reported accurately and retried without duplicate creation.
8. Existing audit and problem responses remain authoritative. Verification includes generated contract consistency, validation boundaries, replay, draft visibility, single-price compatibility and targeted wizard state tests.

## Ownership and verification

Catalogue backend owns migration, flat fields and legacy conversion. Catering backend owns request selection validation/snapshots. Merchant wizard owns creation/editing state and UI. Catalogue UI owns filters/count/shop presentation. Catering frontend owns request selection, shared detail display and terminology. Root owns shared OpenAPI/generated types, integration checks and this record.

New executable rules are assigned to TDD owners using the implementation and TDD skills. Visual styling and generated contracts use local type/build and rendering checks. Existing data is not deleted, and tests use isolated PostgreSQL instances.

## Completed implementation evidence

1. Authority: latest user request authorized the catalogue, catering, wizard and filter changes, including skill/agent use.
2. Context: existing Next.js/FastAPI/PostgreSQL boundaries and frontend AGENTS guidance were inspected; existing user files were preserved.
3. Scope/TDD: catalogue validation/conversion, catering snapshots/minimums, wizard navigation/recovery, filters and product labels received observed Red–Green checks. Styling and generated contracts used type/build/render checks.
4. Delegation: five implementation owners worked within the file boundaries above after two read-only architecture investigations.
5. Execution: compatible internal SKU identities, versioned writes and idempotent requests were preserved; no historical variants were deleted.
6. Evidence: task owners returned focused tests; integrated commands below passed.
7. Findings resolved: legacy digest ordering, admin read-model schema, CSS imports in Node tests, correction after definitive upload failure, unpriced draft editing, and duplicate/internal SKU display text.
8. Local checks: the 8 December pre-merge run of `node --import tsx scripts/test-python.ts --tb=short` passed 246 backend tests; `npm.cmd run check` passed contract generation checks, types, and 107 tests. An isolated production build of the final frontend passed. Browser checks confirmed the 30/70 desktop layout, aligned photo/description bottom edges, full-width catering row, mobile stacking, and catering toggle behavior. `git diff --check` passed.
9. Status: scoped coding and local verification complete. Independent release acceptance, full payment regression through the browser, and physical-device testing were not performed in this change.
10. Handoff: SweetCommerce Persistent was restarted through IntelliJ and the catalogue URL returned HTTP 200. The accompanying pull request includes migrations 11 and 12; existing databases must apply both before running the updated backend.

Browser verification used disposable PostgreSQL and synthetic accounts. Verified category search, four-stage progression/backwards navigation with retained values, two-product publication/completion, filtered count 1/3, editor minimum change to 30, shop visibility, normal cart quantity 1, catering default quantity 30 and below-minimum feedback, and successful catering submission with immutable product details displayed. The preview and its temporary database were stopped afterwards.

Installed-database rollout: created `.cache/catering-before-migration11-20261129.dump` before applying migration 11. Converted the three eligible imported drafts (Catering Package, Tiramisu Cup, Christmas Cheese Platter) into eight individual draft products with copied photos. Original records remain archived and original variant ownership is unchanged. A read-only check confirmed eight replacements from three originals, all eight still drafts. The two quotation-only unpriced drafts were retained.

Retry progress is retained while the wizard remains open; a reload loses in-memory file selections/progress. The form warns before leaving. Partial publication is reported explicitly and a retry resumes confirmed work. Existing published multi-offering products, if added later through a legacy caller, are intentionally excluded from automatic conversion because their capacity/cart semantics require review.
