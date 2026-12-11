-- A lane can be bound to one desktop fingerprint. Existing credentials remain
-- compatible until rotated; newly issued credentials require the binding.
ALTER TABLE lane_credentials ADD COLUMN IF NOT EXISTS hardware_lock_required BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE petc_hardware_locks (
    lane_id UUID PRIMARY KEY REFERENCES lanes(id),
    device_fingerprint_hash CHAR(64) NOT NULL,
    bound_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE petc_hardware_unlock_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lane_id UUID NOT NULL REFERENCES lanes(id),
    code_hash TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    issued_by_super_admin_id UUID REFERENCES super_admin_users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_hardware_unlock_codes_active
    ON petc_hardware_unlock_codes(lane_id, expires_at) WHERE used_at IS NULL;
