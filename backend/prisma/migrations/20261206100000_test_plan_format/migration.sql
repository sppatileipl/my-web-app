-- Test Plan format: header and footer fields of the lab's Excel test plan, and the
-- second "Specification" column. All columns are optional, so existing records stay valid.
ALTER TABLE test_templates
  ADD COLUMN reference_standard   VARCHAR(200),
  ADD COLUMN plan_date            DATE,
  ADD COLUMN no_of_samples        VARCHAR(200),
  ADD COLUMN prepared_designation VARCHAR(120),
  ADD COLUMN approved_designation VARCHAR(120);

ALTER TABLE test_template_parameters ADD COLUMN condition_text VARCHAR(2000);

-- A test job keeps its own copy of the parameters of the plan.
ALTER TABLE test_parameters ADD COLUMN condition_text VARCHAR(2000);
