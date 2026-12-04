-- Phase 10: application settings that an administrator can change on the Settings page.
-- A row exists only for a setting that differs from its default. Changes are kept in audit_logs.
CREATE TABLE system_settings (
  id          BIGSERIAL PRIMARY KEY,
  setting_key VARCHAR(60)   NOT NULL UNIQUE,
  value       VARCHAR(2000) NOT NULL,
  updated_by  BIGINT        NOT NULL REFERENCES users(id),
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT system_settings_key_chk CHECK (setting_key ~ '^[a-z]+\.[A-Za-z]+$')
);
CREATE TRIGGER system_settings_set_updated_at BEFORE UPDATE ON system_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
