ALTER TABLE tenants
    ADD COLUMN billing_contact_name TEXT,
    ADD COLUMN billing_email TEXT,
    ADD COLUMN billing_phone TEXT;

CREATE TABLE billing_invoice_delivery (
    invoice_id          UUID PRIMARY KEY REFERENCES billing_invoices(id),
    recipient_email     TEXT,
    status              TEXT NOT NULL CHECK (status IN (
        'MISSING_EMAIL', 'QUEUED', 'SENDING', 'SUBMITTED', 'SIMULATED', 'FAILED', 'UNKNOWN'
    )),
    attempt_count       INT NOT NULL DEFAULT 0,
    provider_message_id TEXT,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((status = 'MISSING_EMAIL') = (recipient_email IS NULL))
);

CREATE INDEX idx_invoice_delivery_work ON billing_invoice_delivery(updated_at)
    WHERE status IN ('QUEUED', 'SENDING');

ALTER TABLE billing_invoice_delivery ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON billing_invoice_delivery USING (
    invoice_id IN (
        SELECT id FROM billing_invoices
         WHERE tenant_id = current_tenant_id() OR current_tenant_id() IS NULL
    )
);
