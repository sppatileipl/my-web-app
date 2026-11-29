-- Phase 2: customers, products, test requests, attachments, comments, approvals, history

CREATE TABLE customers (
  id             BIGSERIAL PRIMARY KEY,
  code           VARCHAR(20)  NOT NULL,
  name           VARCHAR(160) NOT NULL,
  contact_person VARCHAR(120),
  email          VARCHAR(160),
  phone          VARCHAR(30),
  status         VARCHAR(10)  NOT NULL DEFAULT 'ACTIVE',
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  deleted_at     TIMESTAMPTZ,
  CONSTRAINT customers_status_check CHECK (status IN ('ACTIVE','INACTIVE'))
);
CREATE UNIQUE INDEX customers_code_live_key ON customers (lower(code)) WHERE deleted_at IS NULL;
CREATE INDEX customers_name_idx ON customers (name);

CREATE TABLE products (
  id          BIGSERIAL PRIMARY KEY,
  code        VARCHAR(40)  NOT NULL,
  name        VARCHAR(160) NOT NULL,
  category    VARCHAR(80),
  status      VARCHAR(10)  NOT NULL DEFAULT 'ACTIVE',
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ,
  CONSTRAINT products_status_check CHECK (status IN ('ACTIVE','INACTIVE'))
);
CREATE UNIQUE INDEX products_code_live_key ON products (lower(code)) WHERE deleted_at IS NULL;
CREATE INDEX products_name_idx ON products (name);

-- One row per year; used to build TL-YYYY-NNNN without duplicates
CREATE TABLE request_counters (
  year        INTEGER     PRIMARY KEY,
  last_number INTEGER     NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT request_counters_positive CHECK (last_number > 0)
);

CREATE TABLE test_requests (
  id                 BIGSERIAL PRIMARY KEY,
  request_number     VARCHAR(20)  NOT NULL UNIQUE,
  department_id      BIGINT       NOT NULL REFERENCES departments(id),
  requester_id       BIGINT       NOT NULL REFERENCES users(id),
  project_name       VARCHAR(160) NOT NULL,
  customer_id        BIGINT       REFERENCES customers(id),
  product_id         BIGINT       NOT NULL REFERENCES products(id),
  sample_description VARCHAR(500) NOT NULL,
  sample_quantity    INTEGER      NOT NULL,
  tests_required     VARCHAR(2000) NOT NULL,
  priority           VARCHAR(10)  NOT NULL DEFAULT 'NORMAL',
  required_date      DATE         NOT NULL,
  remarks            VARCHAR(2000),
  status             VARCHAR(30)  NOT NULL DEFAULT 'DRAFT',
  version            INTEGER      NOT NULL DEFAULT 1,
  submitted_at       TIMESTAMPTZ,
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  deleted_at         TIMESTAMPTZ,
  CONSTRAINT test_requests_quantity_check CHECK (sample_quantity BETWEEN 1 AND 100000),
  CONSTRAINT test_requests_priority_check CHECK (priority IN ('LOW','NORMAL','HIGH','URGENT')),
  -- Later phases extend this list through new migrations
  CONSTRAINT test_requests_status_check CHECK (status IN
    ('DRAFT','PENDING_APPROVAL','SENT_BACK','SUBMITTED_TO_LAB','REJECTED','CANCELLED'))
);
CREATE INDEX test_requests_department_idx ON test_requests (department_id, status);
CREATE INDEX test_requests_requester_idx ON test_requests (requester_id);
CREATE INDEX test_requests_status_idx ON test_requests (status);
CREATE INDEX test_requests_required_date_idx ON test_requests (required_date);
CREATE INDEX test_requests_created_idx ON test_requests (created_at DESC);
CREATE INDEX test_requests_product_idx ON test_requests (product_id);
CREATE INDEX test_requests_customer_idx ON test_requests (customer_id);

CREATE TABLE request_attachments (
  id            BIGSERIAL PRIMARY KEY,
  request_id    BIGINT       NOT NULL REFERENCES test_requests(id),
  original_name VARCHAR(200) NOT NULL,
  stored_name   VARCHAR(60)  NOT NULL UNIQUE,
  mime_type     VARCHAR(100) NOT NULL,
  size_bytes    INTEGER      NOT NULL,
  sha256        CHAR(64)     NOT NULL,
  uploaded_by   BIGINT       NOT NULL REFERENCES users(id),
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  deleted_at    TIMESTAMPTZ,
  CONSTRAINT request_attachments_size_check CHECK (size_bytes > 0)
);
CREATE INDEX request_attachments_request_idx ON request_attachments (request_id) WHERE deleted_at IS NULL;

CREATE TABLE comments (
  id         BIGSERIAL PRIMARY KEY,
  request_id BIGINT        NOT NULL REFERENCES test_requests(id),
  user_id    BIGINT        NOT NULL REFERENCES users(id),
  body       VARCHAR(2000) NOT NULL,
  created_at TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ   NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  CONSTRAINT comments_body_check CHECK (length(btrim(body)) > 0)
);
CREATE INDEX comments_request_idx ON comments (request_id);

CREATE TABLE approvals (
  id         BIGSERIAL PRIMARY KEY,
  request_id BIGINT      NOT NULL REFERENCES test_requests(id),
  stage      VARCHAR(20) NOT NULL,
  decision   VARCHAR(20) NOT NULL,
  decided_by BIGINT      NOT NULL REFERENCES users(id),
  remarks    VARCHAR(1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT approvals_stage_check CHECK (stage IN ('DEPT_HEAD')),
  CONSTRAINT approvals_decision_check CHECK (decision IN ('APPROVED','REJECTED','SENT_BACK'))
);
CREATE INDEX approvals_request_idx ON approvals (request_id);

CREATE TABLE request_status_history (
  id          BIGSERIAL PRIMARY KEY,
  request_id  BIGINT      NOT NULL REFERENCES test_requests(id),
  from_status VARCHAR(30),
  to_status   VARCHAR(30) NOT NULL,
  changed_by  BIGINT      NOT NULL REFERENCES users(id),
  remarks     VARCHAR(1000),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX request_status_history_request_idx ON request_status_history (request_id);

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['customers','products','request_counters','test_requests','request_attachments','comments','approvals']
  LOOP
    EXECUTE format('CREATE TRIGGER %I_set_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t, t);
  END LOOP;
END;
$$;
