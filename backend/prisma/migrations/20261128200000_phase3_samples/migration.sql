-- Phase 3: samples, sample attachments and tracking events

ALTER TABLE test_requests DROP CONSTRAINT test_requests_status_check;
ALTER TABLE test_requests ADD CONSTRAINT test_requests_status_check CHECK (status IN
  ('DRAFT','PENDING_APPROVAL','SENT_BACK','SUBMITTED_TO_LAB','SAMPLE_RECEIVED','REJECTED','CANCELLED'));

CREATE TABLE sample_counters (
  year        INTEGER     PRIMARY KEY,
  last_number INTEGER     NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT sample_counters_positive CHECK (last_number > 0)
);

CREATE TABLE samples (
  id               BIGSERIAL PRIMARY KEY,
  sample_code      VARCHAR(20)  NOT NULL UNIQUE,
  request_id       BIGINT       NOT NULL REFERENCES test_requests(id),
  description      VARCHAR(500) NOT NULL,
  quantity         INTEGER      NOT NULL,
  unit             VARCHAR(20)  NOT NULL DEFAULT 'Nos',
  batch_number     VARCHAR(80),
  serial_numbers   VARCHAR(1000),
  condition        VARCHAR(12)  NOT NULL,
  condition_notes  VARCHAR(500),
  received_at      TIMESTAMPTZ  NOT NULL,
  received_from    VARCHAR(120) NOT NULL,
  received_by      BIGINT       NOT NULL REFERENCES users(id),
  storage_location VARCHAR(120),
  status           VARCHAR(12)  NOT NULL DEFAULT 'RECEIVED',
  retest_of_id     BIGINT       REFERENCES samples(id),
  retest_reason    VARCHAR(500),
  version          INTEGER      NOT NULL DEFAULT 1,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
  deleted_at       TIMESTAMPTZ,
  CONSTRAINT samples_quantity_check CHECK (quantity BETWEEN 1 AND 100000),
  CONSTRAINT samples_condition_check CHECK (condition IN ('GOOD','DAMAGED','INCOMPLETE','OTHER')),
  CONSTRAINT samples_condition_notes_check CHECK (condition = 'GOOD' OR length(btrim(coalesce(condition_notes,''))) > 0),
  -- Later phases add testing statuses through new migrations
  CONSTRAINT samples_status_check CHECK (status IN ('RECEIVED','IN_STORAGE','ON_HOLD','REJECTED','RETURNED','DISPOSED')),
  CONSTRAINT samples_retest_check CHECK ((retest_of_id IS NULL) = (retest_reason IS NULL)),
  CONSTRAINT samples_storage_check CHECK (status <> 'IN_STORAGE' OR storage_location IS NOT NULL)
);
CREATE INDEX samples_request_idx ON samples (request_id);
CREATE INDEX samples_status_idx ON samples (status);
CREATE INDEX samples_received_idx ON samples (received_at DESC);
CREATE INDEX samples_batch_idx ON samples (batch_number);
CREATE INDEX samples_retest_idx ON samples (retest_of_id);

CREATE TABLE sample_attachments (
  id            BIGSERIAL PRIMARY KEY,
  sample_id     BIGINT       NOT NULL REFERENCES samples(id),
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
  CONSTRAINT sample_attachments_category_check CHECK (category IN ('PHOTO','DOCUMENT')),
  CONSTRAINT sample_attachments_size_check CHECK (size_bytes > 0)
);
CREATE INDEX sample_attachments_sample_idx ON sample_attachments (sample_id) WHERE deleted_at IS NULL;

-- Chain of custody, including return and disposal records. The API only ever inserts rows.
CREATE TABLE sample_events (
  id           BIGSERIAL PRIMARY KEY,
  sample_id    BIGINT       NOT NULL REFERENCES samples(id),
  event_type   VARCHAR(12)  NOT NULL,
  from_status  VARCHAR(12),
  to_status    VARCHAR(12)  NOT NULL,
  location     VARCHAR(120),
  handed_to    VARCHAR(120),
  method       VARCHAR(120),
  reference_no VARCHAR(80),
  remarks      VARCHAR(1000),
  performed_by BIGINT       NOT NULL REFERENCES users(id),
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT sample_events_type_check CHECK (event_type IN
    ('REGISTERED','UPDATED','STORED','MOVED','HELD','RELEASED','REJECTED','RETURNED','DISPOSED','DELETED')),
  CONSTRAINT sample_events_return_check CHECK (event_type <> 'RETURNED' OR handed_to IS NOT NULL),
  CONSTRAINT sample_events_disposal_check CHECK (event_type <> 'DISPOSED' OR method IS NOT NULL)
);
CREATE INDEX sample_events_sample_idx ON sample_events (sample_id);

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['sample_counters','samples','sample_attachments']
  LOOP
    EXECUTE format('CREATE TRIGGER %I_set_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t, t);
  END LOOP;
END;
$$;
