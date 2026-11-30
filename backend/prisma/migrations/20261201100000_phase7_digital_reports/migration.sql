-- Phase 7: digital reports generated as PDF revisions

ALTER TABLE reports
  ADD COLUMN customer_details VARCHAR(1000),
  ADD COLUMN product_code     VARCHAR(100),
  ADD COLUMN product_group    VARCHAR(150),
  ADD COLUMN specification    VARCHAR(3000),
  ADD COLUMN environment      VARCHAR(500),
  ADD COLUMN statement        VARCHAR(2000),
  ADD COLUMN include_photos   BOOLEAN NOT NULL DEFAULT FALSE;

-- A generated revision keeps the data it was made from, and a fingerprint of that data
ALTER TABLE report_versions
  ADD COLUMN data_hash     CHAR(64),
  ADD COLUMN data_snapshot JSONB,
  ADD CONSTRAINT report_versions_data_check CHECK ((data_hash IS NULL) = (data_snapshot IS NULL));

CREATE OR REPLACE FUNCTION protect_reports() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Reports use soft delete';
  END IF;
  IF NEW.source IS DISTINCT FROM OLD.source THEN
    RAISE EXCEPTION 'The kind of a report cannot be changed';
  END IF;
  IF OLD.status <> 'DRAFT' AND
     (NEW.report_number, NEW.request_id, NEW.sample_id, NEW.engineer_id, NEW.title, NEW.lab_reference,
      NEW.ulr_number, NEW.report_date, NEW.conclusion, NEW.remarks, NEW.current_version, NEW.customer_details,
      NEW.product_code, NEW.product_group, NEW.specification, NEW.environment, NEW.statement, NEW.include_photos)
     IS DISTINCT FROM
     (OLD.report_number, OLD.request_id, OLD.sample_id, OLD.engineer_id, OLD.title, OLD.lab_reference,
      OLD.ulr_number, OLD.report_date, OLD.conclusion, OLD.remarks, OLD.current_version, OLD.customer_details,
      OLD.product_code, OLD.product_group, OLD.specification, OLD.environment, OLD.statement, OLD.include_photos) THEN
    RAISE EXCEPTION 'A report can be edited only while it is a draft';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
