-- A customer can opt into a separate sales workspace via a one-time invitation.
CREATE TABLE sales_person (
  id uuid PRIMARY KEY,
  account_id uuid UNIQUE REFERENCES account(id),
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 80),
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9]{4,20}$'),
  active boolean NOT NULL DEFAULT true,
  invite_hash bytea UNIQUE,
  invite_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  CHECK ((invite_hash IS NULL) = (invite_expires_at IS NULL)),
  CHECK (account_id IS NULL OR invite_hash IS NULL)
);

CREATE TABLE commission_rate (
  person_id uuid NOT NULL REFERENCES sales_person(id),
  effective_month date NOT NULL CHECK (extract(day FROM effective_month) = 1),
  rate_bps integer NOT NULL CHECK (rate_bps BETWEEN 0 AND 10000),
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid NOT NULL REFERENCES account(id),
  PRIMARY KEY (person_id,effective_month)
);

CREATE TABLE commission_statement (
  id uuid PRIMARY KEY,
  person_id uuid NOT NULL REFERENCES sales_person(id),
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  status text NOT NULL CHECK (status IN ('APPROVED','PAID')),
  snapshot jsonb NOT NULL,
  approved_at timestamptz NOT NULL,
  approved_by uuid NOT NULL REFERENCES account(id),
  paid_at timestamptz,
  payment_reference text CHECK (length(payment_reference) BETWEEN 1 AND 120),
  paid_by uuid REFERENCES account(id),
  UNIQUE (person_id,month),
  CHECK ((status = 'PAID') = (paid_at IS NOT NULL)),
  CHECK ((status = 'PAID') = (paid_by IS NOT NULL)),
  CHECK ((status = 'PAID') = (payment_reference IS NOT NULL))
);

ALTER TABLE standard_order ADD COLUMN sales_person_id uuid REFERENCES sales_person(id),
  ADD COLUMN sales_completed_at timestamptz;
ALTER TABLE event_application ADD COLUMN sales_person_id uuid REFERENCES sales_person(id),
  ADD COLUMN sales_completed_at timestamptz;
ALTER TABLE refund_intent ADD COLUMN delivery_minor bigint CHECK (delivery_minor BETWEEN 0 AND amount_minor);

-- Later settlement activity can change updated_at. Only real completion transitions
-- set the earning month, including when re-delivery closes a reopened order.
CREATE FUNCTION sweetcommerce.capture_sales_completion() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.sales_person_id IS DISTINCT FROM OLD.sales_person_id THEN
    RAISE EXCEPTION 'Referral attribution is set at submission' USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'COMPLETED' AND OLD.status IS DISTINCT FROM NEW.status THEN
    NEW.sales_completed_at := NEW.updated_at;
  ELSE
    NEW.sales_completed_at := OLD.sales_completed_at;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER order_sales_completion BEFORE UPDATE OF status, sales_completed_at, sales_person_id ON standard_order
  FOR EACH ROW EXECUTE FUNCTION sweetcommerce.capture_sales_completion();
CREATE TRIGGER event_sales_completion BEFORE UPDATE OF status, sales_completed_at, sales_person_id ON event_application
  FOR EACH ROW EXECUTE FUNCTION sweetcommerce.capture_sales_completion();

CREATE INDEX order_sales_month ON standard_order(sales_person_id, sales_completed_at)
  WHERE sales_person_id IS NOT NULL;
CREATE INDEX event_sales_month ON event_application(sales_person_id, sales_completed_at)
  WHERE sales_person_id IS NOT NULL;
CREATE INDEX commission_open_cases ON settlement_case(charge_id) WHERE status = 'OPEN';

GRANT SELECT, INSERT ON sales_person, commission_rate, commission_statement TO sweetcommerce_api;
GRANT UPDATE (account_id, active, invite_hash, invite_expires_at, version) ON sales_person TO sweetcommerce_api;
GRANT UPDATE (rate_bps, created_at, actor_id) ON commission_rate TO sweetcommerce_api;
GRANT UPDATE (status, paid_at, payment_reference, paid_by) ON commission_statement TO sweetcommerce_api;
