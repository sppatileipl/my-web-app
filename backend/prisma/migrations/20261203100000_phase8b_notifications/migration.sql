-- Phase 8B: in-application notifications

CREATE TABLE notifications (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT       NOT NULL REFERENCES users(id),
  type       VARCHAR(40)  NOT NULL,
  -- Only record numbers and dates; the text is built in the user's language
  params     JSONB        NOT NULL DEFAULT '{}',
  link       VARCHAR(200) NOT NULL,
  -- Set for reminders, so that each is sent once per person and due date
  dedupe_key VARCHAR(120),
  read_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
  -- Links stay inside the application
  CONSTRAINT notifications_link_check CHECK (link LIKE '/%' AND link NOT LIKE '//%'),
  CONSTRAINT notifications_dedupe_uq UNIQUE (user_id, dedupe_key)
);
CREATE INDEX notifications_user_idx ON notifications (user_id, id DESC);
CREATE INDEX notifications_unread_idx ON notifications (user_id) WHERE read_at IS NULL;
CREATE TRIGGER notifications_set_updated_at BEFORE UPDATE ON notifications
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
