-- TESDA credentials belong to the authorised person who performed a test.
-- V22 may already be installed, so keep its center record and make its
-- former TESDA columns optional while moving new records to this table.
ALTER TABLE center_ltms_accreditations
    ALTER COLUMN tesda_accr_no DROP NOT NULL,
    ALTER COLUMN tesda_exp_date DROP NOT NULL,
    DROP CONSTRAINT IF EXISTS center_ltms_accreditations_nonblank;

CREATE TABLE center_ltms_technicians (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id       UUID NOT NULL REFERENCES tenants(id),
    full_name       TEXT NOT NULL,
    tesda_accr_no   TEXT NOT NULL,
    tesda_exp_date  DATE NOT NULL,
    active          BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by      UUID REFERENCES super_admin_users(id),
    CONSTRAINT center_ltms_technicians_nonblank CHECK (btrim(full_name) <> '' AND btrim(tesda_accr_no) <> '')
);
CREATE UNIQUE INDEX center_ltms_technicians_name_unique
    ON center_ltms_technicians (tenant_id, lower(full_name));
CREATE INDEX center_ltms_technicians_active_idx
    ON center_ltms_technicians (tenant_id, active) WHERE active;
ALTER TABLE center_ltms_technicians ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON center_ltms_technicians
    USING (tenant_id = current_tenant_id() OR current_tenant_id() IS NULL);
