-- A zero amount ends the preceding recurring goal from this month onward.
CREATE TABLE sales_target (
  person_id uuid NOT NULL REFERENCES sales_person(id),
  effective_month date NOT NULL CHECK (extract(day FROM effective_month) = 1),
  amount_minor bigint NOT NULL CHECK (amount_minor BETWEEN 0 AND 99999999999),
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid NOT NULL REFERENCES account(id),
  PRIMARY KEY (person_id, effective_month)
);

GRANT SELECT, INSERT ON sales_target TO sweetcommerce_api;
GRANT UPDATE (amount_minor, created_at, actor_id) ON sales_target TO sweetcommerce_api;
