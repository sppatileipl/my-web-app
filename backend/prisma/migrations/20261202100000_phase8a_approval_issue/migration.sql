-- Phase 8A: QA review, approval, issue and revision of issued reports

ALTER TABLE reports
  ADD COLUMN reviewed_at     TIMESTAMPTZ,
  ADD COLUMN reviewed_by     BIGINT REFERENCES users(id),
  ADD COLUMN approved_at     TIMESTAMPTZ,
  ADD COLUMN approved_by     BIGINT REFERENCES users(id),
  ADD COLUMN issue_count     INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN revision_reason VARCHAR(500);

-- A report under revision is edited like a draft, so it is no longer required to be complete
ALTER TABLE reports DROP CONSTRAINT reports_submitted_check;
ALTER TABLE reports
  ADD CONSTRAINT reports_submitted_check CHECK (
    status NOT IN ('UNDER_REVIEW','APPROVED','ISSUED') OR
    (current_version > 0 AND conclusion IS NOT NULL AND submitted_at IS NOT NULL AND submitted_by IS NOT NULL
     AND first_submitted_at IS NOT NULL)),
  ADD CONSTRAINT reports_reviewed_check CHECK ((reviewed_at IS NULL) = (reviewed_by IS NULL)),
  ADD CONSTRAINT reports_approved_check CHECK (
    (approved_at IS NULL) = (approved_by IS NULL)
    AND (approved_by IS NULL OR (reviewed_by IS NOT NULL AND approved_by <> reviewed_by))),
  ADD CONSTRAINT reports_signed_check CHECK (status NOT IN ('APPROVED','ISSUED') OR approved_by IS NOT NULL),
  ADD CONSTRAINT reports_issue_check CHECK (
    issue_count >= 0 AND (status NOT IN ('ISSUED','REVISED') OR issue_count > 0)
    AND (status <> 'DRAFT' OR issue_count = 0) AND (deleted_at IS NULL OR issue_count = 0));

-- What was issued. It is never changed, also while a later revision is being prepared.
CREATE TABLE report_issues (
  id                BIGSERIAL PRIMARY KEY,
  report_id         BIGINT       NOT NULL REFERENCES reports(id),
  issue_no          INTEGER      NOT NULL,
  report_version_id BIGINT       NOT NULL REFERENCES report_versions(id),
  title             VARCHAR(200) NOT NULL,
  conclusion        VARCHAR(12)  NOT NULL,
  reason            VARCHAR(500),
  reviewed_by       BIGINT       NOT NULL REFERENCES users(id),
  reviewed_at       TIMESTAMPTZ  NOT NULL,
  approved_by       BIGINT       NOT NULL REFERENCES users(id),
  approved_at       TIMESTAMPTZ  NOT NULL,
  issued_by         BIGINT       NOT NULL REFERENCES users(id),
  issued_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  -- The final PDF of a digital report. A manual report issues the files of its revision unchanged.
  original_name     VARCHAR(255),
  stored_name       VARCHAR(64)  UNIQUE,
  size_bytes        INTEGER,
  sha256            CHAR(64),
  CONSTRAINT report_issues_number_uq UNIQUE (report_id, issue_no),
  CONSTRAINT report_issues_reason_check CHECK (issue_no > 0 AND (issue_no = 1) = (reason IS NULL)),
  CONSTRAINT report_issues_file_check CHECK (
    num_nulls(original_name, stored_name, size_bytes, sha256) IN (0, 4) AND (size_bytes IS NULL OR size_bytes > 0))
);
CREATE INDEX report_issues_version_idx ON report_issues (report_version_id);

CREATE FUNCTION protect_report_issues() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'An issued report cannot be changed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM reports r JOIN report_versions v ON v.report_id = r.id
                 WHERE r.id = NEW.report_id AND r.status = 'APPROVED' AND NEW.issue_no = r.issue_count + 1
                   AND v.id = NEW.report_version_id AND v.version_no = r.current_version) THEN
    RAISE EXCEPTION 'Only the approved revision of a report can be issued';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER report_issues_protected BEFORE INSERT OR UPDATE OR DELETE ON report_issues
  FOR EACH ROW EXECUTE FUNCTION protect_report_issues();

CREATE OR REPLACE FUNCTION protect_reports() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Reports use soft delete';
  END IF;
  IF NEW.source IS DISTINCT FROM OLD.source THEN
    RAISE EXCEPTION 'The kind of a report cannot be changed';
  END IF;
  IF OLD.status NOT IN ('DRAFT','REVISED') AND
     (NEW.report_number, NEW.request_id, NEW.sample_id, NEW.engineer_id, NEW.title, NEW.lab_reference,
      NEW.ulr_number, NEW.report_date, NEW.conclusion, NEW.remarks, NEW.current_version, NEW.customer_details,
      NEW.product_code, NEW.product_group, NEW.specification, NEW.environment, NEW.statement, NEW.include_photos)
     IS DISTINCT FROM
     (OLD.report_number, OLD.request_id, OLD.sample_id, OLD.engineer_id, OLD.title, OLD.lab_reference,
      OLD.ulr_number, OLD.report_date, OLD.conclusion, OLD.remarks, OLD.current_version, OLD.customer_details,
      OLD.product_code, OLD.product_group, OLD.specification, OLD.environment, OLD.statement, OLD.include_photos) THEN
    RAISE EXCEPTION 'A report can be edited only while it is a draft';
  END IF;
  IF NEW.status <> OLD.status AND NOT (
       (OLD.status = 'DRAFT'        AND NEW.status IN ('UNDER_REVIEW','CANCELLED'))
    OR (OLD.status = 'REVISED'      AND NEW.status IN ('UNDER_REVIEW','CANCELLED'))
    OR (OLD.status = 'UNDER_REVIEW' AND NEW.status IN ('DRAFT','REVISED','APPROVED','CANCELLED'))
    OR (OLD.status = 'APPROVED'     AND NEW.status IN ('DRAFT','REVISED','ISSUED','CANCELLED'))
    OR (OLD.status = 'ISSUED'       AND NEW.status IN ('REVISED','CANCELLED'))) THEN
    RAISE EXCEPTION 'A report cannot go from % to %', OLD.status, NEW.status;
  END IF;
  -- Signatures: set once at their step, and cleared only when the report goes back for changes
  IF (NEW.reviewed_by, NEW.reviewed_at) IS DISTINCT FROM (OLD.reviewed_by, OLD.reviewed_at) AND NOT (
       (OLD.status = 'UNDER_REVIEW' AND NEW.status = 'UNDER_REVIEW' AND OLD.reviewed_by IS NULL)
    OR (NEW.reviewed_by IS NULL AND NEW.status IN ('DRAFT','REVISED'))) THEN
    RAISE EXCEPTION 'The review record cannot be changed';
  END IF;
  IF (NEW.approved_by, NEW.approved_at) IS DISTINCT FROM (OLD.approved_by, OLD.approved_at) AND NOT (
       (OLD.status = 'UNDER_REVIEW' AND NEW.status = 'APPROVED')
    OR (NEW.approved_by IS NULL AND NEW.status IN ('DRAFT','REVISED'))) THEN
    RAISE EXCEPTION 'The approval record cannot be changed';
  END IF;
  IF NEW.issue_count <> OLD.issue_count AND NOT (
       OLD.status = 'APPROVED' AND NEW.status = 'ISSUED' AND NEW.issue_count = OLD.issue_count + 1) THEN
    RAISE EXCEPTION 'The issue number cannot be changed';
  END IF;
  IF OLD.status = 'APPROVED' AND NEW.status = 'ISSUED' AND (NEW.issue_count = OLD.issue_count OR NOT EXISTS (
       SELECT 1 FROM report_issues WHERE report_id = NEW.id AND issue_no = NEW.issue_count)) THEN
    RAISE EXCEPTION 'A report is issued only together with its issue record';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION protect_report_links() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Report links use soft delete';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.report_id <> OLD.report_id THEN
    RAISE EXCEPTION 'A report link cannot be moved';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM reports WHERE id = NEW.report_id AND status IN ('DRAFT','REVISED')) THEN
    RAISE EXCEPTION 'A report can be edited only while it is a draft';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION report_version_needs_draft() RETURNS TRIGGER AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM reports WHERE id = NEW.report_id AND status IN ('DRAFT','REVISED')) THEN
    RAISE EXCEPTION 'A revision can be added only to a draft report';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION report_file_needs_draft() RETURNS TRIGGER AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM report_versions v JOIN reports r ON r.id = v.report_id
                 WHERE v.id = NEW.report_version_id AND r.status IN ('DRAFT','REVISED') AND v.version_no = r.current_version + 1) THEN
    RAISE EXCEPTION 'Files can be added only while a new revision of a draft is being saved';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
