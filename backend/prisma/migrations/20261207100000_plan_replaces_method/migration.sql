-- The Test Plan replaces the Test Method. A plan now holds its test type and standard itself.
-- Nothing is deleted: test_methods and test_templates.method_id stay for older history.
ALTER TABLE test_templates ADD COLUMN test_type_id BIGINT REFERENCES test_types(id);

UPDATE test_templates t SET test_type_id = m.test_type_id FROM test_methods m WHERE m.id = t.method_id;

UPDATE test_templates t SET reference_standard = s.code
  FROM test_methods m JOIN test_standards s ON s.id = m.standard_id
 WHERE m.id = t.method_id AND t.reference_standard IS NULL;

ALTER TABLE test_templates ALTER COLUMN test_type_id SET NOT NULL;
ALTER TABLE test_templates ALTER COLUMN method_id DROP NOT NULL;
CREATE INDEX test_templates_type_idx ON test_templates (test_type_id);
