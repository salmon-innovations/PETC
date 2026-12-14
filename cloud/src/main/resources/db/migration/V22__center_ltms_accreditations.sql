-- Trusted, center-scoped values required by the LTMS CEC accreditation object.
-- They are deliberately separate from the desktop evidence bundle: a lane may
-- not choose the accreditation used for a government submission.
CREATE TABLE center_ltms_accreditations (
    tenant_id       UUID PRIMARY KEY REFERENCES tenants(id),
    tesda_accr_no   TEXT NOT NULL,
    tesda_exp_date  DATE NOT NULL,
    petc_accr_exp   DATE NOT NULL,
    petc_auth_exp   DATE NOT NULL,
    revision        INTEGER NOT NULL DEFAULT 0,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by      UUID REFERENCES super_admin_users(id),
    CONSTRAINT center_ltms_accreditations_nonblank CHECK (btrim(tesda_accr_no) <> ''),
    CONSTRAINT center_ltms_accreditations_revision CHECK (revision >= 0)
);

ALTER TABLE center_ltms_accreditations ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON center_ltms_accreditations
    USING (tenant_id = current_tenant_id() OR current_tenant_id() IS NULL);
