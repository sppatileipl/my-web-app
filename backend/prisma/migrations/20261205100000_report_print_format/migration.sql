-- Print format of a digital report: the internal layout or the layout for NABL accredited work.
-- Existing reports keep the internal layout they were made with.
ALTER TABLE reports ADD COLUMN print_format VARCHAR(10) NOT NULL DEFAULT 'INTERNAL';
ALTER TABLE reports ADD CONSTRAINT reports_print_format_check CHECK (print_format IN ('INTERNAL','NABL'));
