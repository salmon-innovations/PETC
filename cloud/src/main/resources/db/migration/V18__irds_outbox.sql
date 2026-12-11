-- Immutable acceptance snapshots prevent later edits/re-acceptance of a submission
-- from changing the record awaiting IRDS delivery.
CREATE TABLE irds_outbox (
    submission_id UUID NOT NULL REFERENCES submissions(id),
    acceptance_seq INTEGER NOT NULL CHECK (acceptance_seq > 0),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    center_id TEXT NOT NULL,
    lane_id UUID NOT NULL REFERENCES lanes(id),
    test_id TEXT NOT NULL,
    cec_number TEXT NOT NULL CHECK (cec_number ~ '^[0-9]{14}$'),
    petc_name TEXT NOT NULL,
    petc_code TEXT NOT NULL,
    lane_number INTEGER NOT NULL,
    lane_count INTEGER NOT NULL,
    accepted_at TIMESTAMPTZ NOT NULL,
    upload_started_at TIMESTAMPTZ,
    canonical_payload JSONB NOT NULL,
    state TEXT NOT NULL DEFAULT 'PENDING' CHECK (state IN
        ('PENDING', 'IN_FLIGHT', 'COMPLETED', 'RECONCILING', 'ACTION_REQUIRED')),
    claim_token UUID,
    claim_lease_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (submission_id, acceptance_seq),
    CHECK ((state = 'IN_FLIGHT') = (claim_token IS NOT NULL AND claim_lease_until IS NOT NULL))
);
CREATE INDEX idx_irds_outbox_pending ON irds_outbox(created_at, submission_id, acceptance_seq)
    WHERE state = 'PENDING';
CREATE INDEX idx_irds_outbox_expired ON irds_outbox(claim_lease_until)
    WHERE state = 'IN_FLIGHT';

ALTER TABLE irds_outbox ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON irds_outbox
    USING (tenant_id = current_tenant_id() OR current_tenant_id() IS NULL);
