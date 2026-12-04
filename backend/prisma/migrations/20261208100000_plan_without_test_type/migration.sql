-- A Test Plan no longer needs a test type. Plans that already have one keep it,
-- so their reports still show the discipline. Nothing is deleted.
ALTER TABLE test_templates ALTER COLUMN test_type_id DROP NOT NULL;
