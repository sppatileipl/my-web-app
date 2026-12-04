-- Workflow change: no Department Head approval by default, and no separate QA review.
-- The Lab Manager reviews and approves a submitted report in one step.

-- The approver may also be the recorded reviewer
ALTER TABLE reports DROP CONSTRAINT reports_approved_check;
ALTER TABLE reports
  ADD CONSTRAINT reports_approved_check CHECK (
    (approved_at IS NULL) = (approved_by IS NULL)
    AND (approved_by IS NULL OR reviewed_by IS NOT NULL));

-- New requests go straight to the laboratory. The setting stays and can be turned on again.
ALTER TABLE departments ALTER COLUMN requires_head_approval SET DEFAULT false;
UPDATE departments SET requires_head_approval = false, updated_at = now() WHERE requires_head_approval;

-- The separate review permission no longer exists
DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code = 'reports.review');
DELETE FROM permissions WHERE code = 'reports.review';

-- Remove the QA Engineer role if no account ever used it. Otherwise the application hides it.
DELETE FROM role_permissions WHERE role_id IN (
  SELECT r.id FROM roles r WHERE r.code = 'QA_ENGINEER' AND NOT EXISTS (SELECT 1 FROM users u WHERE u.role_id = r.id));
DELETE FROM roles r WHERE r.code = 'QA_ENGINEER' AND NOT EXISTS (SELECT 1 FROM users u WHERE u.role_id = r.id);
