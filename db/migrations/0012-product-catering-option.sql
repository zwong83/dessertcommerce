-- Keep existing products in the catering catalogue; merchants can opt out.
ALTER TABLE sweetcommerce.product
    ADD COLUMN catering_enabled boolean NOT NULL DEFAULT true;
