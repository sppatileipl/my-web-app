-- Phase 5A: test master (types, standards, methods, templates and their parameters)

CREATE TABLE test_types (
  id          BIGSERIAL PRIMARY KEY,
  code        VARCHAR(20)   NOT NULL,
  name        VARCHAR(160)  NOT NULL,
  discipline  VARCHAR(80)   NOT NULL,
  description VARCHAR(1000),
  status      VARCHAR(10)   NOT NULL DEFAULT 'ACTIVE',
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ,
  CONSTRAINT test_types_status_check CHECK (status IN ('ACTIVE','INACTIVE'))
);
CREATE UNIQUE INDEX test_types_code_uq ON test_types (upper(code)) WHERE deleted_at IS NULL;

CREATE TABLE test_standards (
  id          BIGSERIAL PRIMARY KEY,
  code        VARCHAR(60)   NOT NULL,
  body        VARCHAR(10)   NOT NULL,
  title       VARCHAR(250)  NOT NULL,
  edition     VARCHAR(40),
  customer_id BIGINT        REFERENCES customers(id),
  status      VARCHAR(10)   NOT NULL DEFAULT 'ACTIVE',
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ,
  CONSTRAINT test_standards_body_check CHECK (body IN ('IS','IEC','ISO','ASTM','UL','CUSTOMER','OTHER')),
  CONSTRAINT test_standards_status_check CHECK (status IN ('ACTIVE','INACTIVE'))
);
CREATE UNIQUE INDEX test_standards_code_uq ON test_standards (upper(code)) WHERE deleted_at IS NULL;
CREATE INDEX test_standards_customer_idx ON test_standards (customer_id);

CREATE TABLE test_methods (
  id              BIGSERIAL PRIMARY KEY,
  code            VARCHAR(30)   NOT NULL,
  name            VARCHAR(200)  NOT NULL,
  test_type_id    BIGINT        NOT NULL REFERENCES test_types(id),
  standard_id     BIGINT        REFERENCES test_standards(id),
  clause_no       VARCHAR(40),
  sop_reference   VARCHAR(120),
  description     VARCHAR(4000),
  estimated_hours NUMERIC(7,2),
  status          VARCHAR(10)   NOT NULL DEFAULT 'ACTIVE',
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
  deleted_at      TIMESTAMPTZ,
  CONSTRAINT test_methods_status_check CHECK (status IN ('ACTIVE','INACTIVE')),
  CONSTRAINT test_methods_hours_check CHECK (estimated_hours IS NULL OR estimated_hours > 0)
);
CREATE UNIQUE INDEX test_methods_code_uq ON test_methods (upper(code)) WHERE deleted_at IS NULL;
CREATE INDEX test_methods_type_idx ON test_methods (test_type_id);
CREATE INDEX test_methods_standard_idx ON test_methods (standard_id);

CREATE TABLE test_templates (
  id                  BIGSERIAL PRIMARY KEY,
  code                VARCHAR(30)   NOT NULL,
  revision            INTEGER       NOT NULL,
  name                VARCHAR(200)  NOT NULL,
  method_id           BIGINT        NOT NULL REFERENCES test_methods(id),
  layout              VARCHAR(10)   NOT NULL,
  status              VARCHAR(10)   NOT NULL DEFAULT 'DRAFT',
  procedure_text      VARCHAR(4000),
  acceptance_criteria VARCHAR(2000),
  row_heading         VARCHAR(60)   NOT NULL,
  -- One suggested row label per line, for example R Phase / Y Phase / B Phase.
  default_rows        VARCHAR(2000),
  version             INTEGER       NOT NULL DEFAULT 1,
  created_by          BIGINT        NOT NULL REFERENCES users(id),
  activated_by        BIGINT        REFERENCES users(id),
  activated_at        TIMESTAMPTZ,
  created_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
  deleted_at          TIMESTAMPTZ,
  CONSTRAINT test_templates_code_check CHECK (code ~ '^[A-Z0-9][A-Z0-9._-]{1,29}$'),
  CONSTRAINT test_templates_revision_check CHECK (revision >= 1),
  CONSTRAINT test_templates_layout_check CHECK (layout IN ('TABLE','CHECKLIST','LOG')),
  CONSTRAINT test_templates_status_check CHECK (status IN ('DRAFT','ACTIVE','RETIRED')),
  CONSTRAINT test_templates_activation_check CHECK (
    num_nonnulls(activated_by, activated_at) IN (0, 2) AND (status = 'DRAFT') = (activated_at IS NULL))
);
-- A revision number is never reused, even after a draft is deleted.
CREATE UNIQUE INDEX test_templates_revision_uq ON test_templates (code, revision);
CREATE UNIQUE INDEX test_templates_one_active_uq ON test_templates (code) WHERE status = 'ACTIVE' AND deleted_at IS NULL;
CREATE UNIQUE INDEX test_templates_one_draft_uq ON test_templates (code) WHERE status = 'DRAFT' AND deleted_at IS NULL;
CREATE INDEX test_templates_method_idx ON test_templates (method_id);
CREATE INDEX test_templates_status_idx ON test_templates (status) WHERE deleted_at IS NULL;

CREATE TABLE test_template_parameters (
  id            BIGSERIAL PRIMARY KEY,
  template_id   BIGINT        NOT NULL REFERENCES test_templates(id),
  param_key     VARCHAR(30)   NOT NULL,
  name          VARCHAR(200)  NOT NULL,
  clause_no     VARCHAR(40),
  specification VARCHAR(2000),
  kind          VARCHAR(12)   NOT NULL,
  scope         VARCHAR(6)    NOT NULL DEFAULT 'ROW',
  unit          VARCHAR(30),
  decimals      SMALLINT,
  min_value     NUMERIC(20,6),
  max_value     NUMERIC(20,6),
  nominal_value NUMERIC(20,6),
  formula       VARCHAR(300),
  required      BOOLEAN       NOT NULL DEFAULT TRUE,
  sort_order    INTEGER       NOT NULL,
  created_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT template_parameters_key_check CHECK (param_key ~ '^[a-z][a-z0-9_]{0,29}$'),
  CONSTRAINT template_parameters_kind_check CHECK (kind IN ('NUMERIC','CALCULATED','PASS_FAIL','OBSERVATION','TEXT')),
  CONSTRAINT template_parameters_scope_check CHECK (scope IN ('ROW','COMMON')),
  CONSTRAINT template_parameters_decimals_check CHECK (decimals IS NULL OR decimals BETWEEN 0 AND 6),
  CONSTRAINT template_parameters_limits_check CHECK (
    (kind IN ('NUMERIC','CALCULATED') OR num_nonnulls(min_value, max_value, nominal_value) = 0)
    AND (min_value IS NULL OR max_value IS NULL OR min_value <= max_value)),
  CONSTRAINT template_parameters_formula_check CHECK ((kind = 'CALCULATED') = (formula IS NOT NULL))
);
CREATE UNIQUE INDEX template_parameters_key_uq ON test_template_parameters (template_id, param_key);
CREATE UNIQUE INDEX template_parameters_order_uq ON test_template_parameters (template_id, sort_order);

-- Limits of an activated template cannot be changed, not even outside the API.
CREATE FUNCTION protect_template_parameters() RETURNS TRIGGER AS $$
DECLARE parent BIGINT;
BEGIN
  FOREACH parent IN ARRAY (
    CASE TG_OP WHEN 'INSERT' THEN ARRAY[NEW.template_id]
               WHEN 'DELETE' THEN ARRAY[OLD.template_id]
               ELSE ARRAY[OLD.template_id, NEW.template_id] END)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM test_templates WHERE id = parent AND status = 'DRAFT') THEN
      RAISE EXCEPTION 'Parameters can only be changed while the template is a draft';
    END IF;
  END LOOP;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER template_parameters_draft_only BEFORE INSERT OR UPDATE OR DELETE ON test_template_parameters
  FOR EACH ROW EXECUTE FUNCTION protect_template_parameters();

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['test_types','test_standards','test_methods','test_templates','test_template_parameters']
  LOOP
    EXECUTE format('CREATE TRIGGER %I_set_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t, t);
  END LOOP;
END;
$$;
