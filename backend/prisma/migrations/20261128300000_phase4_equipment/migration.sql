-- Phase 4: equipment master, calibration and maintenance

CREATE TABLE equipment (
  id                          BIGSERIAL PRIMARY KEY,
  equipment_code              VARCHAR(30)  NOT NULL,
  name                        VARCHAR(160) NOT NULL,
  category                    VARCHAR(80),
  make                        VARCHAR(100) NOT NULL,
  model                       VARCHAR(100) NOT NULL,
  serial_number               VARCHAR(100) NOT NULL,
  location                    VARCHAR(120) NOT NULL,
  range_accuracy              VARCHAR(300),
  commissioned_on             DATE,
  remarks                     VARCHAR(1000),
  status                      VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE',
  calibration_required        BOOLEAN      NOT NULL DEFAULT TRUE,
  calibration_interval_months INTEGER,
  maintenance_interval_months INTEGER,
  -- The next five columns are derived from the records below. The API recalculates
  -- them in the same transaction as every calibration or maintenance change.
  last_calibration_date       DATE,
  calibration_result          VARCHAR(8),
  calibration_due_date        DATE,
  recalibration_pending       BOOLEAN      NOT NULL DEFAULT FALSE,
  maintenance_due_date        DATE,
  version                     INTEGER      NOT NULL DEFAULT 1,
  created_at                  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at                  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  deleted_at                  TIMESTAMPTZ,
  CONSTRAINT equipment_code_check CHECK (equipment_code ~ '^[A-Z0-9][A-Z0-9._-]{1,29}$'),
  CONSTRAINT equipment_status_check CHECK (status IN ('ACTIVE','UNDER_MAINTENANCE','OUT_OF_SERVICE','RETIRED')),
  CONSTRAINT equipment_cal_interval_check CHECK (calibration_interval_months IS NULL OR calibration_interval_months BETWEEN 1 AND 120),
  CONSTRAINT equipment_cal_required_check CHECK (NOT calibration_required OR calibration_interval_months IS NOT NULL),
  CONSTRAINT equipment_mnt_interval_check CHECK (maintenance_interval_months IS NULL OR maintenance_interval_months BETWEEN 1 AND 120),
  CONSTRAINT equipment_cal_result_check CHECK (calibration_result IS NULL OR calibration_result IN ('PASS','LIMITED','FAIL'))
);
-- A code stays reserved even after deletion, because printed QR labels carry it.
CREATE UNIQUE INDEX equipment_code_uq ON equipment (equipment_code);
CREATE INDEX equipment_status_idx ON equipment (status) WHERE deleted_at IS NULL;
CREATE INDEX equipment_cal_due_idx ON equipment (calibration_due_date) WHERE deleted_at IS NULL;
CREATE INDEX equipment_mnt_due_idx ON equipment (maintenance_due_date) WHERE deleted_at IS NULL;
CREATE INDEX equipment_serial_idx ON equipment (serial_number);

CREATE TABLE equipment_calibrations (
  id                 BIGSERIAL PRIMARY KEY,
  equipment_id       BIGINT       NOT NULL REFERENCES equipment(id),
  calibration_date   DATE         NOT NULL,
  next_due_date      DATE,
  result             VARCHAR(8)   NOT NULL,
  calibration_type   VARCHAR(10)  NOT NULL,
  agency             VARCHAR(160) NOT NULL,
  certificate_number VARCHAR(100) NOT NULL,
  reference_standard VARCHAR(200),
  remarks            VARCHAR(1000),
  recorded_by        BIGINT       NOT NULL REFERENCES users(id),
  cert_original_name VARCHAR(200),
  cert_stored_name   VARCHAR(60)  UNIQUE,
  cert_mime_type     VARCHAR(100),
  cert_size_bytes    INTEGER,
  cert_sha256        CHAR(64),
  voided_at          TIMESTAMPTZ,
  voided_by          BIGINT       REFERENCES users(id),
  void_reason        VARCHAR(500),
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT calibrations_result_check CHECK (result IN ('PASS','LIMITED','FAIL')),
  CONSTRAINT calibrations_type_check CHECK (calibration_type IN ('INTERNAL','EXTERNAL')),
  -- A failed calibration has no validity period; every other result must have one.
  CONSTRAINT calibrations_due_check CHECK (
    (result = 'FAIL' AND next_due_date IS NULL) OR
    (result <> 'FAIL' AND next_due_date IS NOT NULL AND next_due_date > calibration_date)),
  CONSTRAINT calibrations_limit_check CHECK (result = 'PASS' OR length(btrim(coalesce(remarks,''))) > 0),
  CONSTRAINT calibrations_cert_check CHECK (
    num_nonnulls(cert_original_name, cert_stored_name, cert_mime_type, cert_size_bytes, cert_sha256) IN (0, 5)),
  CONSTRAINT calibrations_void_check CHECK (num_nonnulls(voided_at, voided_by, void_reason) IN (0, 3))
);
CREATE INDEX calibrations_equipment_idx ON equipment_calibrations (equipment_id, calibration_date DESC);
CREATE INDEX calibrations_date_idx ON equipment_calibrations (calibration_date DESC);
CREATE UNIQUE INDEX calibrations_certificate_uq ON equipment_calibrations (equipment_id, upper(certificate_number))
  WHERE voided_at IS NULL;

CREATE TABLE equipment_maintenance (
  id                      BIGSERIAL PRIMARY KEY,
  equipment_id            BIGINT        NOT NULL REFERENCES equipment(id),
  maintenance_type        VARCHAR(12)   NOT NULL,
  status                  VARCHAR(12)   NOT NULL DEFAULT 'SCHEDULED',
  scheduled_date          DATE          NOT NULL,
  started_on              DATE,
  completed_on            DATE,
  completed_at            TIMESTAMPTZ,
  description             VARCHAR(1000) NOT NULL,
  action_taken            VARCHAR(2000),
  performed_by_name       VARCHAR(160),
  cost                    NUMERIC(12,2),
  next_due_date           DATE,
  recalibration_required  BOOLEAN       NOT NULL DEFAULT FALSE,
  equipment_status_before VARCHAR(20),
  cancel_reason           VARCHAR(500),
  created_by              BIGINT        NOT NULL REFERENCES users(id),
  version                 INTEGER       NOT NULL DEFAULT 1,
  created_at              TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT maintenance_type_check CHECK (maintenance_type IN ('PREVENTIVE','BREAKDOWN','INSPECTION')),
  CONSTRAINT maintenance_status_check CHECK (status IN ('SCHEDULED','IN_PROGRESS','COMPLETED','CANCELLED')),
  CONSTRAINT maintenance_progress_check CHECK (status <> 'IN_PROGRESS' OR
    (started_on IS NOT NULL AND equipment_status_before IS NOT NULL)),
  CONSTRAINT maintenance_completed_check CHECK (status <> 'COMPLETED' OR
    (started_on IS NOT NULL AND completed_on IS NOT NULL AND completed_at IS NOT NULL AND
     completed_on >= started_on AND action_taken IS NOT NULL AND performed_by_name IS NOT NULL)),
  CONSTRAINT maintenance_cancel_check CHECK (status <> 'CANCELLED' OR cancel_reason IS NOT NULL),
  CONSTRAINT maintenance_cost_check CHECK (cost IS NULL OR cost >= 0),
  CONSTRAINT maintenance_next_due_check CHECK (next_due_date IS NULL OR next_due_date > completed_on)
);
CREATE INDEX maintenance_equipment_idx ON equipment_maintenance (equipment_id, scheduled_date DESC);
CREATE INDEX maintenance_status_idx ON equipment_maintenance (status, scheduled_date);
-- Only one job can be running on a machine at a time.
CREATE UNIQUE INDEX maintenance_one_running_uq ON equipment_maintenance (equipment_id) WHERE status = 'IN_PROGRESS';

-- Equipment history. The API only ever inserts rows.
CREATE TABLE equipment_events (
  id           BIGSERIAL PRIMARY KEY,
  equipment_id BIGINT        NOT NULL REFERENCES equipment(id),
  event_type   VARCHAR(30)   NOT NULL,
  from_status  VARCHAR(20),
  to_status    VARCHAR(20)   NOT NULL,
  details      VARCHAR(1000),
  performed_by BIGINT        NOT NULL REFERENCES users(id),
  created_at   TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX equipment_events_equipment_idx ON equipment_events (equipment_id);

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['equipment','equipment_calibrations','equipment_maintenance']
  LOOP
    EXECUTE format('CREATE TRIGGER %I_set_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t, t);
  END LOOP;
END;
$$;
