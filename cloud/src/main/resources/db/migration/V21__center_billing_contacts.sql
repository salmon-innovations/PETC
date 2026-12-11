CREATE TABLE center_billing_contacts (
    tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    contact_name TEXT,
    email TEXT,
    phone TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT center_billing_contacts_email_length CHECK (email IS NULL OR length(email) <= 254),
    CONSTRAINT center_billing_contacts_phone_length CHECK (phone IS NULL OR length(phone) <= 40)
);
