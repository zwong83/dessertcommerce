# Gather Dessert on Vercel Hobby

This is a personal test deployment. It runs the storefront and FastAPI on
[Vercel Services](https://vercel.com/docs/services) and uses a separate
[Neon Free](https://neon.com/pricing) PostgreSQL database. No existing customer
accounts, payments, orders, or uploads are copied. Use fictional data only.
The site requires a separate tester password. The API is reachable from the
web service through a private binding. Small uploads are encrypted and saved
in the test database so they survive function restarts.

## Prepare the test accounts and project

1. Create a [Vercel Hobby account](https://vercel.com/signup) and sign in on this
   PC with `npx vercel login`. Create a separate project for Gather Dessert
   testing. Use its assigned `https://…vercel.app` address.
2. Create a fresh **Neon Free** project with **PostgreSQL 18** through Vercel
   Marketplace, or use PostgreSQL 16 through Neon directly, preferably near
   Singapore, and a database named `sweetcommerce_vercel_staging`. Use direct
   connection URLs with TLS. This app uses PostgreSQL session locks, so do not
   use the pooled endpoint. Generate distinct passwords for the three roles.
3. Using the test database owner, run `roles.sql` through `psql` with
   `SC_MIGRATION_PASSWORD`, `SC_API_PASSWORD`, and `SC_WORKER_PASSWORD` set
   in the process environment. Use the migration-role connection as
   `SWEETCOMMERCE_MIGRATION_DATABASE_URL` to run
   `python -m sweetcommerce.migrate` for PostgreSQL 16, or
   `python deploy/vercel/migrate.py` for PostgreSQL 18, with `backend` on `PYTHONPATH`.
   Then apply `uploads.sql` as the migration role in the same database.

Configure these runtime variables in the **test project only**:

| Variable | Value |
| --- | --- |
| `SWEETCOMMERCE_TEST_DEPLOYMENT` | `vercel` |
| `SWEETCOMMERCE_ORIGIN` | The exact HTTPS address assigned to this test site |
| `DATABASE_URL` | The direct TLS connection for `sweetcommerce_api` |
| `SWEETCOMMERCE_WORKER_DATABASE_URL` | The direct TLS connection for `sweetcommerce_worker` |
| `SWEETCOMMERCE_IDENTITY_KEY` | A new 32-byte random key encoded as unpadded URL-safe base64 (43 characters) |
| `SWEETCOMMERCE_TEST_SITE_PASSWORD` | A new random URL-safe tester password of at least 24 characters |
| `SWEETCOMMERCE_LOG_DIR` | `/tmp/sweetcommerce-logs` |

Store secrets privately. Keep the identity key with the database backup;
changing it invalidates sessions and makes existing uploads unreadable.
Keep the migration URL on the operator machine. Vercel supplies
`SWEETCOMMERCE_API_ORIGIN` through the private service binding.

## Prepare, deploy, and test

The root `vercel.json` supports deployment directly from a clean checkout.
Connect the repository to the dedicated Hobby test project and use the
repository root as its Root Directory. After configuring the database and
variables, merge the release branch into `main` to deploy through GitHub,
or run `npx vercel deploy --prod` from the repository root.
“Production” here means the stable address of the separate test project.

For a manual deployment from an isolated upload folder, run
`python deploy/vercel/prepare.py`. It copies app source and lockfiles into
`.cache`. Link and deploy that folder with the same Vercel CLI commands.
Database migrations remain a separate step for either deployment method.

Verify the domain prompts for the tester password (username `tester`) and
loads the storefront after sign-in. Create a merchant setup link locally
using the migration URL and the documented
`sweetcommerce.identity.merchant_setup` command. Use a test phone such as
`+60000000001`. Publish a sample product, register a dummy customer, and
place a test order. Use fake receipt images under 4 MB, as Vercel Hobby
functions have a [4.5 MB request limit](https://vercel.com/docs/functions/limitations#request-body-size).
Repeat reads after a redeploy to check that test data persists.

The worker is configured at zero instances by default. For expiry and
simulated delivery tests, scale it to one instance in Singapore in the
project's Daemons controls, then scale it back to zero. The default poller
keeps the database awake while running. Both the worker and database have
free quotas; leave the worker paused between test sessions.
[Daemon limits](https://vercel.com/docs/daemons/limits) explain when the
worker stops if its free quota runs out.

Keep the previous deployment and back up the test database before changing
the schema. Vercel rollback changes the served code, while database recovery
uses a database restore. Back up encrypted objects with the database.
