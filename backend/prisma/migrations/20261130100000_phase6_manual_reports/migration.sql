-- Phase 6: manually prepared test reports with an immutable revision history

CREATE TABLE report_counters (
  year        INTEGER     PRIMARY KEY,
  last_number INTEGER     NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT report_counters_positive CHECK (last_number > 0)
);

CREATE TABLE reports (
  id                 BIGSERIAL PRIMARY KEY,
  report_number      VARCHAR(20)   NOT NULL UNIQUE,
  source             VARCHAR(8)    NOT NULL DEFAULT 'MANUAL',
  request_id         BIGINT        NOT NULL REFERENCES test_requests(id),
  sample_id          BIGINT        NOT NULL REFERENCES samples(id),
  engineer_id        BIGINT        NOT NULL REFERENCES users(id),
  title              VARCHAR(200)  NOT NULL,
  lab_reference      VARCHAR(60),
  ulr_number         VARCHAR(40),
  report_date        DATE          NOT NULL,
  conclusion         VARCHAR(12),
  remarks            VARCHAR(2000),
  status             VARCHAR(12)   NOT NULL DEFAULT 'DRAFT',
  current_version    INTEGER       NOT NULL DEFAULT 0,
  first_submitted_at TIMESTAMPTZ,
  submitted_at       TIMESTAMPTZ,
  submitted_by       BIGINT        REFERENCES users(id),
  return_reason      VARCHAR(500),
  cancel_reason      VARCHAR(500),
  version            INTEGER       NOT NULL DEFAULT 1,
  created_by         BIGINT        NOT NULL REFERENCES users(id),
  created_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
  deleted_at         TIMESTAMPTZ,
  CONSTRAINT reports_source_check CHECK (source IN ('MANUAL','DIGITAL')),
  -- APPROVED, ISSUED and REVISED are used from Phase 8
  CONSTRAINT reports_status_check CHECK (status IN ('DRAFT','UNDER_REVIEW','APPROVED','ISSUED','REVISED','CANCELLED')),
  CONSTRAINT reports_conclusion_check CHECK (conclusion IS NULL OR conclusion IN ('PASS','FAIL','OBSERVATION','NA')),
  CONSTRAINT reports_versions_check CHECK (current_version >= 0),
  CONSTRAINT reports_submitted_check CHECK (
    status NOT IN ('UNDER_REVIEW','APPROVED','ISSUED','REVISED') OR
    (current_version > 0 AND conclusion IS NOT NULL AND submitted_at IS NOT NULL AND submitted_by IS NOT NULL
     AND first_submitted_at IS NOT NULL)),
  CONSTRAINT reports_cancel_check CHECK (status <> 'CANCELLED' OR cancel_reason IS NOT NULL)
);
CREATE INDEX reports_sample_idx ON reports (sample_id);
CREATE INDEX reports_request_idx ON reports (request_id);
CREATE INDEX reports_engineer_idx ON reports (engineer_id, status);
CREATE INDEX reports_status_idx ON reports (status);
CREATE INDEX reports_date_idx ON reports (report_date);
-- The laboratory's own report number cannot be used by two live reports
CREATE UNIQUE INDEX reports_lab_reference_uq ON reports (lower(lab_reference))
  WHERE lab_reference IS NOT NULL AND deleted_at IS NULL AND status <> 'CANCELLED';

CREATE TABLE report_jobs (
  id         BIGSERIAL PRIMARY KEY,
  report_id  BIGINT      NOT NULL REFERENCES reports(id),
  job_id     BIGINT      NOT NULL REFERENCES test_jobs(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX report_jobs_uq ON report_jobs (report_id, job_id) WHERE deleted_at IS NULL;
CREATE INDEX report_jobs_job_idx ON report_jobs (job_id);

-- Machines not covered by a linked job, for example for tests recorded outside the application
CREATE TABLE report_equipment (
  id                   BIGSERIAL PRIMARY KEY,
  report_id            BIGINT       NOT NULL REFERENCES reports(id),
  equipment_id         BIGINT       NOT NULL REFERENCES equipment(id),
  certificate_number   VARCHAR(100),
  calibration_due_date DATE,
  created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  deleted_at           TIMESTAMPTZ
);
CREATE UNIQUE INDEX report_equipment_uq ON report_equipment (report_id, equipment_id) WHERE deleted_at IS NULL;
CREATE INDEX report_equipment_equipment_idx ON report_equipment (equipment_id);

CREATE TABLE report_versions (
  id          BIGSERIAL PRIMARY KEY,
  report_id   BIGINT        NOT NULL REFERENCES reports(id),
  version_no  INTEGER       NOT NULL,
  change_note VARCHAR(500)  NOT NULL,
  uploaded_by BIGINT        NOT NULL REFERENCES users(id),
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT report_versions_no_check CHECK (version_no > 0)
);
CREATE UNIQUE INDEX report_versions_uq ON report_versions (report_id, version_no);

CREATE TABLE report_version_files (
  id                BIGSERIAL PRIMARY KEY,
  report_version_id BIGINT       NOT NULL REFERENCES report_versions(id),
  original_name     VARCHAR(200) NOT NULL,
  stored_name       VARCHAR(60)  NOT NULL UNIQUE,
  mime_type         VARCHAR(100) NOT NULL,
  size_bytes        INTEGER      NOT NULL,
  sha256            CHAR(64)     NOT NULL,
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT report_version_files_size_check CHECK (size_bytes > 0)
);
CREATE INDEX report_version_files_version_idx ON report_version_files (report_version_id);

CREATE TABLE report_events (
  id           BIGSERIAL PRIMARY KEY,
  report_id    BIGINT        NOT NULL REFERENCES reports(id),
  event_type   VARCHAR(20)   NOT NULL,
  details      VARCHAR(1000),
  performed_by BIGINT        NOT NULL REFERENCES users(id),
  created_at   TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX report_events_report_idx ON report_events (report_id);

-- The rules below also hold for changes made outside the API.
CREATE FUNCTION protect_reports() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Reports use soft delete';
  END IF;
  IF OLD.status <> 'DRAFT' AND
     (NEW.report_number, NEW.source, NEW.request_id, NEW.sample_id, NEW.engineer_id, NEW.title, NEW.lab_reference,
      NEW.ulr_number, NEW.report_date, NEW.conclusion, NEW.remarks, NEW.current_version)
     IS DISTINCT FROM
     (OLD.report_number, OLD.source, OLD.request_id, OLD.sample_id, OLD.engineer_id, OLD.title, OLD.lab_reference,
      OLD.ulr_number, OLD.report_date, OLD.conclusion, OLD.remarks, OLD.current_version) THEN
    RAISE EXCEPTION 'A report can be edited only while it is a draft';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER reports_draft_edit_only BEFORE UPDATE OR DELETE ON reports
  FOR EACH ROW EXECUTE FUNCTION protect_reports();

CREATE FUNCTION protect_report_links() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Report links use soft delete';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.report_id <> OLD.report_id THEN
    RAISE EXCEPTION 'A report link cannot be moved';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM reports WHERE id = NEW.report_id AND status = 'DRAFT') THEN
    RAISE EXCEPTION 'A report can be edited only while it is a draft';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER report_jobs_draft_only BEFORE INSERT OR UPDATE OR DELETE ON report_jobs
  FOR EACH ROW EXECUTE FUNCTION protect_report_links();
CREATE TRIGGER report_equipment_draft_only BEFORE INSERT OR UPDATE OR DELETE ON report_equipment
  FOR EACH ROW EXECUTE FUNCTION protect_report_links();

CREATE FUNCTION protect_report_history() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Report revisions and their files cannot be changed';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER report_versions_immutable BEFORE UPDATE OR DELETE ON report_versions
  FOR EACH ROW EXECUTE FUNCTION protect_report_history();
CREATE TRIGGER report_version_files_immutable BEFORE UPDATE OR DELETE ON report_version_files
  FOR EACH ROW EXECUTE FUNCTION protect_report_history();

CREATE FUNCTION report_version_needs_draft() RETURNS TRIGGER AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM reports WHERE id = NEW.report_id AND status = 'DRAFT') THEN
    RAISE EXCEPTION 'A revision can be added only to a draft report';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER report_versions_draft_only BEFORE INSERT ON report_versions
  FOR EACH ROW EXECUTE FUNCTION report_version_needs_draft();

CREATE FUNCTION report_file_needs_draft() RETURNS TRIGGER AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM report_versions v JOIN reports r ON r.id = v.report_id
                 WHERE v.id = NEW.report_version_id AND r.status = 'DRAFT' AND v.version_no = r.current_version + 1) THEN
    RAISE EXCEPTION 'Files can be added only while a new revision of a draft is being saved';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER report_version_files_draft_only BEFORE INSERT ON report_version_files
  FOR EACH ROW EXECUTE FUNCTION report_file_needs_draft();

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['report_counters','reports','report_jobs','report_equipment']
  LOOP
    EXECUTE format('CREATE TRIGGER %I_set_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t, t);
  END LOOP;
END;
$$;
