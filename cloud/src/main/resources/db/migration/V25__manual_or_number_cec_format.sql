-- CEC numbers now append the manually entered center OR number:
-- YYYY + five-digit PETC code + 0 + 1-to-10-digit OR number.
ALTER TABLE irds_outbox
    DROP CONSTRAINT IF EXISTS irds_outbox_cec_number_check;

ALTER TABLE irds_outbox
    ADD CONSTRAINT irds_outbox_cec_number_check
    CHECK (cec_number ~ '^[0-9]{11,20}$');

CREATE UNIQUE INDEX IF NOT EXISTS submissions_tenant_cec_number_unique
    ON submissions (tenant_id, cec_number)
    WHERE cec_number IS NOT NULL;
