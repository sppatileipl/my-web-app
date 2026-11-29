-- Phase 5B: test jobs, job parameters, results, check points, timer and result files

CREATE TABLE test_job_counters (
  year        INTEGER     PRIMARY KEY,
  last_number INTEGER     NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT test_job_counters_positive CHECK (last_number > 0)
);

CREATE TABLE test_jobs (
  id                 BIGSERIAL PRIMARY KEY,
  job_number         VARCHAR(20)   NOT NULL UNIQUE,
  sample_id          BIGINT        NOT NULL REFERENCES samples(id),
  template_id        BIGINT        NOT NULL REFERENCES test_templates(id),
  engineer_id        BIGINT        NOT NULL REFERENCES users(id),
  planned_start      DATE          NOT NULL,
  planned_end        DATE          NOT NULL,
  instructions       VARCHAR(2000),
  status             VARCHAR(12)   NOT NULL DEFAULT 'SCHEDULED',
  row_labels         JSONB         NOT NULL DEFAULT '[]',
  verdict            VARCHAR(12),
  remarks            VARCHAR(2000),
  calibration_lapsed BOOLEAN       NOT NULL DEFAULT FALSE,
  started_at         TIMESTAMPTZ,
  submitted_at       TIMESTAMPTZ,
  submitted_by       BIGINT        REFERENCES users(id),
  cancel_reason      VARCHAR(500),
  version            INTEGER       NOT NULL DEFAULT 1,
  created_by         BIGINT        NOT NULL REFERENCES users(id),
  created_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
  deleted_at         TIMESTAMPTZ,
  CONSTRAINT test_jobs_status_check CHECK (status IN ('SCHEDULED','IN_PROGRESS','SUBMITTED','CANCELLED')),
  CONSTRAINT test_jobs_dates_check CHECK (planned_end >= planned_start),
  CONSTRAINT test_jobs_verdict_check CHECK (verdict IS NULL OR verdict IN ('PASS','FAIL','OBSERVATION','NA')),
  CONSTRAINT test_jobs_submit_check CHECK (
    status <> 'SUBMITTED' OR (verdict IS NOT NULL AND submitted_at IS NOT NULL AND submitted_by IS NOT NULL)),
  CONSTRAINT test_jobs_cancel_check CHECK (status <> 'CANCELLED' OR cancel_reason IS NOT NULL)
);
CREATE INDEX test_jobs_sample_idx ON test_jobs (sample_id);
CREATE INDEX test_jobs_engineer_idx ON test_jobs (engineer_id, status);
CREATE INDEX test_jobs_status_idx ON test_jobs (status);
CREATE INDEX test_jobs_plan_idx ON test_jobs (planned_start, planned_end);
CREATE INDEX test_jobs_verdict_idx ON test_jobs (verdict);

-- The certificate details in force when the machine was assigned or the timer last started
CREATE TABLE test_job_equipment (
  id                   BIGSERIAL PRIMARY KEY,
  job_id               BIGINT       NOT NULL REFERENCES test_jobs(id),
  equipment_id         BIGINT       NOT NULL REFERENCES equipment(id),
  certificate_number   VARCHAR(100),
  calibration_date     DATE,
  calibration_due_date DATE,
  created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  deleted_at           TIMESTAMPTZ
);
CREATE UNIQUE INDEX test_job_equipment_uq ON test_job_equipment (job_id, equipment_id) WHERE deleted_at IS NULL;
CREATE INDEX test_job_equipment_equipment_idx ON test_job_equipment (equipment_id);

-- Copy of the template parameters, so that a job never changes when a template does
CREATE TABLE test_parameters (
  id            BIGSERIAL PRIMARY KEY,
  job_id        BIGINT        NOT NULL REFERENCES test_jobs(id),
  param_key     VARCHAR(30)   NOT NULL,
  name          VARCHAR(200)  NOT NULL,
  clause_no     VARCHAR(40),
  specification VARCHAR(2000),
  kind          VARCHAR(12)   NOT NULL,
  scope         VARCHAR(6)    NOT NULL,
  unit          VARCHAR(30),
  decimals      SMALLINT,
  min_value     NUMERIC(20,6),
  max_value     NUMERIC(20,6),
  nominal_value NUMERIC(20,6),
  formula       VARCHAR(300),
  required      BOOLEAN       NOT NULL,
  sort_order    INTEGER       NOT NULL,
  created_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT test_parameters_kind_check CHECK (kind IN ('NUMERIC','CALCULATED','PASS_FAIL','OBSERVATION','TEXT')),
  CONSTRAINT test_parameters_scope_check CHECK (scope IN ('ROW','COMMON'))
);
CREATE UNIQUE INDEX test_parameters_key_uq ON test_parameters (job_id, param_key);

CREATE TABLE test_results (
  id              BIGSERIAL PRIMARY KEY,
  job_id          BIGINT       NOT NULL REFERENCES test_jobs(id),
  parameter_id    BIGINT       NOT NULL REFERENCES test_parameters(id),
  row_label       VARCHAR(60),
  value_text      VARCHAR(500),
  entered_verdict VARCHAR(12),
  display_value   VARCHAR(500),
  verdict         VARCHAR(12),
  entered_by      BIGINT       NOT NULL REFERENCES users(id),
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  deleted_at      TIMESTAMPTZ,
  CONSTRAINT test_results_entered_check CHECK (entered_verdict IS NULL OR entered_verdict IN ('PASS','FAIL','OBSERVATION','NA')),
  CONSTRAINT test_results_verdict_check CHECK (verdict IS NULL OR verdict IN ('PASS','FAIL','OBSERVATION','NA'))
);
CREATE UNIQUE INDEX test_results_cell_uq ON test_results (job_id, parameter_id, coalesce(row_label, '')) WHERE deleted_at IS NULL;
CREATE INDEX test_results_job_idx ON test_results (job_id);
CREATE INDEX test_results_verdict_idx ON test_results (verdict) WHERE deleted_at IS NULL;

-- Check points of a long test, for example endurance cycles
CREATE TABLE test_job_logs (
  id         BIGSERIAL PRIMARY KEY,
  job_id     BIGINT        NOT NULL REFERENCES test_jobs(id),
  logged_on  DATE          NOT NULL,
  counter    BIGINT,
  condition  VARCHAR(6)    NOT NULL,
  remarks    VARCHAR(500)  NOT NULL,
  created_by BIGINT        NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ   NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  CONSTRAINT test_job_logs_condition_check CHECK (condition IN ('OK','NOT_OK','INFO')),
  CONSTRAINT test_job_logs_counter_check CHECK (counter IS NULL OR counter >= 0)
);
CREATE INDEX test_job_logs_job_idx ON test_job_logs (job_id);

CREATE TABLE test_job_time_entries (
  id         BIGSERIAL PRIMARY KEY,
  job_id     BIGINT      NOT NULL REFERENCES test_jobs(id),
  started_at TIMESTAMPTZ NOT NULL,
  stopped_at TIMESTAMPTZ,
  started_by BIGINT      NOT NULL REFERENCES users(id),
  stopped_by BIGINT      REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT time_entries_order_check CHECK (stopped_at IS NULL OR stopped_at >= started_at)
);
-- Only one running timer per job
CREATE UNIQUE INDEX test_job_time_open_uq ON test_job_time_entries (job_id) WHERE stopped_at IS NULL;
CREATE INDEX test_job_time_job_idx ON test_job_time_entries (job_id);

CREATE TABLE result_attachments (
  id            BIGSERIAL PRIMARY KEY,
  job_id        BIGINT       NOT NULL REFERENCES test_jobs(id),
  category      VARCHAR(10)  NOT NULL,
  original_name VARCHAR(200) NOT NULL,
  stored_name   VARCHAR(60)  NOT NULL UNIQUE,
  mime_type     VARCHAR(100) NOT NULL,
  size_bytes    INTEGER      NOT NULL,
  sha256        CHAR(64)     NOT NULL,
  uploaded_by   BIGINT       NOT NULL REFERENCES users(id),
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  deleted_at    TIMESTAMPTZ,
  CONSTRAINT result_attachments_category_check CHECK (category IN ('PHOTO','RAW_DATA','DOCUMENT')),
  CONSTRAINT result_attachments_size_check CHECK (size_bytes > 0)
);
CREATE INDEX result_attachments_job_idx ON result_attachments (job_id) WHERE deleted_at IS NULL;

-- History shown on the job page. The API only ever inserts rows.
CREATE TABLE test_job_events (
  id           BIGSERIAL PRIMARY KEY,
  job_id       BIGINT        NOT NULL REFERENCES test_jobs(id),
  event_type   VARCHAR(20)   NOT NULL,
  details      VARCHAR(1000),
  performed_by BIGINT        NOT NULL REFERENCES users(id),
  created_at   TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX test_job_events_job_idx ON test_job_events (job_id);

-- A job's copied limits can never be edited, and submitted results are frozen, also outside the API.
CREATE FUNCTION protect_test_parameters() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Job parameters cannot be changed';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER test_parameters_immutable BEFORE UPDATE OR DELETE ON test_parameters
  FOR EACH ROW EXECUTE FUNCTION protect_test_parameters();

CREATE FUNCTION protect_test_results() RETURNS TRIGGER AS $$
DECLARE parent BIGINT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Results use soft delete';
  END IF;
  FOREACH parent IN ARRAY (CASE TG_OP WHEN 'INSERT' THEN ARRAY[NEW.job_id] ELSE ARRAY[OLD.job_id, NEW.job_id] END)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM test_jobs WHERE id = parent AND status = 'IN_PROGRESS') THEN
      RAISE EXCEPTION 'Results can only be changed while the job is in progress';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER test_results_in_progress_only BEFORE INSERT OR UPDATE OR DELETE ON test_results
  FOR EACH ROW EXECUTE FUNCTION protect_test_results();

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['test_job_counters','test_jobs','test_job_equipment','test_parameters','test_results',
    'test_job_logs','test_job_time_entries','result_attachments']
  LOOP
    EXECUTE format('CREATE TRIGGER %I_set_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t, t);
  END LOOP;
END;
$$;
