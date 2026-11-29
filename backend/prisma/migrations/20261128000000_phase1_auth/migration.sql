-- Phase 1: authentication, users, roles, departments, audit trail

CREATE TABLE departments (
  id                     BIGSERIAL PRIMARY KEY,
  code                   VARCHAR(20)  NOT NULL,
  name                   VARCHAR(120) NOT NULL,
  requires_head_approval BOOLEAN      NOT NULL DEFAULT TRUE,
  status                 VARCHAR(10)  NOT NULL DEFAULT 'ACTIVE',
  created_at             TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ  NOT NULL DEFAULT now(),
  deleted_at             TIMESTAMPTZ,
  CONSTRAINT departments_status_check CHECK (status IN ('ACTIVE','INACTIVE'))
);
CREATE UNIQUE INDEX departments_code_live_key ON departments (lower(code)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX departments_name_live_key ON departments (lower(name)) WHERE deleted_at IS NULL;

CREATE TABLE roles (
  id          BIGSERIAL PRIMARY KEY,
  code        VARCHAR(40)  NOT NULL UNIQUE,
  name        VARCHAR(80)  NOT NULL,
  description VARCHAR(255),
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE permissions (
  id          BIGSERIAL PRIMARY KEY,
  code        VARCHAR(60)  NOT NULL UNIQUE,
  module      VARCHAR(40)  NOT NULL,
  description VARCHAR(255) NOT NULL,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE role_permissions (
  role_id       BIGINT      NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id BIGINT      NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (role_id, permission_id)
);
CREATE INDEX role_permissions_permission_idx ON role_permissions (permission_id);

CREATE TABLE users (
  id                    BIGSERIAL PRIMARY KEY,
  employee_code         VARCHAR(30),
  full_name             VARCHAR(120) NOT NULL,
  email                 VARCHAR(160) NOT NULL,
  password_hash         VARCHAR(100) NOT NULL,
  role_id               BIGINT       NOT NULL REFERENCES roles(id),
  department_id         BIGINT       REFERENCES departments(id),
  status                VARCHAR(10)  NOT NULL DEFAULT 'ACTIVE',
  language              VARCHAR(2)   NOT NULL DEFAULT 'en',
  must_change_password  BOOLEAN      NOT NULL DEFAULT TRUE,
  failed_login_attempts INTEGER      NOT NULL DEFAULT 0,
  locked_until          TIMESTAMPTZ,
  last_login_at         TIMESTAMPTZ,
  created_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
  deleted_at            TIMESTAMPTZ,
  CONSTRAINT users_status_check CHECK (status IN ('ACTIVE','INACTIVE')),
  CONSTRAINT users_language_check CHECK (language IN ('en','mr')),
  CONSTRAINT users_email_lower_check CHECK (email = lower(email))
);
CREATE UNIQUE INDEX users_email_live_key ON users (email) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX users_employee_code_live_key ON users (lower(employee_code))
  WHERE deleted_at IS NULL AND employee_code IS NOT NULL;
CREATE INDEX users_role_idx ON users (role_id);
CREATE INDEX users_department_idx ON users (department_id);
CREATE INDEX users_full_name_idx ON users (full_name);

CREATE TABLE refresh_tokens (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT      NOT NULL REFERENCES users(id),
  session_id UUID        NOT NULL,
  token_hash CHAR(64)    NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at    TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  ip_address VARCHAR(45),
  user_agent VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id);
CREATE INDEX refresh_tokens_session_idx ON refresh_tokens (session_id);

CREATE TABLE password_reset_tokens (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT      NOT NULL REFERENCES users(id),
  token_hash CHAR(64)    NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX password_reset_tokens_user_idx ON password_reset_tokens (user_id);

CREATE TABLE audit_logs (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT      REFERENCES users(id),
  action      VARCHAR(40) NOT NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id   BIGINT,
  old_value   JSONB,
  new_value   JSONB,
  ip_address  VARCHAR(45),
  user_agent  VARCHAR(255),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_entity_idx ON audit_logs (entity_type, entity_id);
CREATE INDEX audit_logs_user_idx ON audit_logs (user_id);
CREATE INDEX audit_logs_created_idx ON audit_logs (created_at DESC);
CREATE INDEX audit_logs_action_idx ON audit_logs (action);

-- Audit rows are append-only (audit_logs deliberately has no updated_at)
CREATE FUNCTION audit_logs_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only; % is not allowed', TG_OP;
END;
$$;
CREATE TRIGGER audit_logs_no_change BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable();
CREATE TRIGGER audit_logs_no_truncate BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION audit_logs_immutable();

CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['departments','roles','permissions','role_permissions','users','refresh_tokens','password_reset_tokens']
  LOOP
    EXECUTE format('CREATE TRIGGER %I_set_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t, t);
  END LOOP;
END;
$$;
