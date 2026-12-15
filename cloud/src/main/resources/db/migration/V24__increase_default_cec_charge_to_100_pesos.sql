-- Price only affects future submissions. Each existing submission retains
-- its immutable charge_snapshot_centavos for a correct billing/audit history.
UPDATE platform_settings
   SET value = '10000'::jsonb,
       updated_at = now(),
       updated_by = 'system-migration-v24'
 WHERE key = 'wallet.charge_per_upload_centavos'
   AND value = '8000'::jsonb;

-- Centers that explicitly inherited the former PHP 80.00 commercial rate
-- move to the requested PHP 100.00 rate. Other negotiated prices remain.
UPDATE tenants
   SET cec_charge_override_centavos = 10000
 WHERE cec_charge_override_centavos = 8000;

ALTER TABLE submissions
    ALTER COLUMN charge_snapshot_centavos SET DEFAULT 10000;
