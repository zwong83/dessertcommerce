\set ON_ERROR_STOP on
\getenv migration_password SC_MIGRATION_PASSWORD
\getenv api_password SC_API_PASSWORD
\getenv worker_password SC_WORKER_PASSWORD

BEGIN;
DO $check$
BEGIN
    IF current_database() <> 'sweetcommerce_vercel_staging' OR
       current_setting('server_version_num')::integer / 10000 NOT IN (16, 18) THEN
        RAISE EXCEPTION 'Expected a dedicated PostgreSQL 16 or 18 test database.';
    END IF;
END
$check$;
CREATE ROLE sweetcommerce_migration LOGIN PASSWORD :'migration_password' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE sweetcommerce_api LOGIN PASSWORD :'api_password' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE sweetcommerce_worker LOGIN PASSWORD :'worker_password' NOSUPERUSER NOCREATEDB NOCREATEROLE;
REVOKE ALL ON DATABASE sweetcommerce_vercel_staging FROM PUBLIC;
GRANT CONNECT, CREATE ON DATABASE sweetcommerce_vercel_staging TO sweetcommerce_migration;
GRANT CONNECT ON DATABASE sweetcommerce_vercel_staging TO sweetcommerce_api, sweetcommerce_worker;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
COMMIT;
