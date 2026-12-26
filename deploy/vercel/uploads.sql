CREATE TABLE IF NOT EXISTS sweetcommerce.vercel_test_object (
    id bytea PRIMARY KEY CHECK (octet_length(id) = 32),
    payload bytea NOT NULL CHECK (octet_length(payload) BETWEEN 28 AND 5242908)
);

REVOKE ALL ON TABLE sweetcommerce.vercel_test_object FROM PUBLIC;
GRANT SELECT, INSERT, DELETE ON TABLE sweetcommerce.vercel_test_object TO sweetcommerce_api;
