ALTER TABLE users
    ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_users_tenant_last_login
    ON users (tenant_id, last_login_at DESC NULLS LAST);
