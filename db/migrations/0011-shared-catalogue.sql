-- Product details are shared by ordinary orders and catering requests.
ALTER TABLE product ADD COLUMN description text
  CHECK (description IS NULL OR length(description) <= 2000);
ALTER TABLE product ADD COLUMN catering_min_quantity integer NOT NULL DEFAULT 20
  CHECK (catering_min_quantity BETWEEN 1 AND 999);

-- Preserve source IDs for historical orders while making legacy offerings independent products.
CREATE TABLE catalogue_conversion (
  source_variant_id uuid PRIMARY KEY REFERENCES variant(id),
  product_id uuid NOT NULL UNIQUE REFERENCES product(id),
  converted_at timestamptz NOT NULL
);
GRANT SELECT, INSERT ON catalogue_conversion TO sweetcommerce_api;
