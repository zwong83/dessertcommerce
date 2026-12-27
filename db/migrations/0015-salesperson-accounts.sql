-- A salesperson signs in independently. The same phone may also own a customer account.
ALTER TABLE account DROP CONSTRAINT account_role_check,
  ADD CONSTRAINT account_role_check CHECK (role IN ('CUSTOMER', 'ADMIN', 'SALESPERSON')),
  ADD CONSTRAINT account_sales_phone CHECK (role <> 'SALESPERSON' OR
    (phone_e164 IS NOT NULL AND phone_e164 ~ '^\+[1-9][0-9]{7,14}$'));
CREATE UNIQUE INDEX account_sales_phone_unique ON account(phone_e164) WHERE role = 'SALESPERSON';

CREATE TABLE salesperson_profile (
  account_id uuid PRIMARY KEY REFERENCES account(id),
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  email text CHECK (length(email) BETWEEN 3 AND 254),
  username text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9][a-z0-9_.-]{2,31}$'),
  password_hash text NOT NULL CHECK (password_hash LIKE '$argon2id$%')
);
GRANT SELECT, INSERT ON salesperson_profile TO sweetcommerce_api;
GRANT UPDATE (password_hash) ON salesperson_profile TO sweetcommerce_api;

ALTER TABLE customer_password_attempt DROP CONSTRAINT customer_password_attempt_operation_check,
  ADD CONSTRAINT customer_password_attempt_operation_check CHECK (operation IN (
    'PASSWORD_SIGN_IN', 'PASSWORD_SIGN_UP', 'PASSWORD_CHANGE', 'MERCHANT_PASSWORD_SIGN_IN',
    'SALESPERSON_PASSWORD_SIGN_IN', 'SALESPERSON_SETUP'
  ));

-- Preserve the sales record and all financial foreign keys. A merchant can now
-- reissue a private setup link without copying a customer's credentials.
ALTER TABLE sales_person ADD COLUMN legacy_customer_id uuid UNIQUE REFERENCES account(id);
UPDATE sales_person SET legacy_customer_id = account_id, account_id = NULL, version = version + 1
  WHERE account_id IS NOT NULL;
ALTER TABLE sales_person DROP CONSTRAINT sales_person_account_id_fkey,
  ADD CONSTRAINT sales_person_account_id_fkey FOREIGN KEY (account_id) REFERENCES salesperson_profile(account_id);
