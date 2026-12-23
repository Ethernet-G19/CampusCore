-- ============================================================
-- V6: Cohort identity for batches
-- Ticket #36 (Governance Polling Engine and Notice Scoping)
-- batch_number identifies a cohort (e.g. B24) across degrees.
-- batch_id still identifies one degree-specific batch row.
-- ============================================================

ALTER TABLE batches ADD COLUMN batch_number VARCHAR(20);

-- Safe backfill: only names that are already exactly "B" + digits.
-- Every other row stays NULL and must be set by an admin.
UPDATE batches
SET batch_number = upper(trim(name))
WHERE trim(name) ~* '^B[0-9]{1,6}$';

ALTER TABLE batches ADD CONSTRAINT ck_batch_number_format
    CHECK (batch_number IS NULL OR batch_number ~ '^B[0-9]{1,6}$');

CREATE INDEX idx_batches_batch_number ON batches (batch_number);