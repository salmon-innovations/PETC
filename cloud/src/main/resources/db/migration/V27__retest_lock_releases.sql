CREATE TABLE retest_lock_releases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    lane_id UUID NOT NULL REFERENCES lanes(id),
    plate_number VARCHAR(16) NOT NULL,
    reason VARCHAR(500) NOT NULL,
    issued_by UUID NOT NULL REFERENCES super_admin_users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    consumed_device_id VARCHAR(255)
);

CREATE INDEX idx_retest_lock_releases_lane_plate
    ON retest_lock_releases (lane_id, plate_number, expires_at DESC)
    WHERE consumed_at IS NULL;
