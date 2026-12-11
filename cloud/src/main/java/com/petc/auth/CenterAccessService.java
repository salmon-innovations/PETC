package com.petc.auth;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.UUID;

/**
 * Centralizes the conditions that allow a center's human users to access the
 * product. A valid password alone must not keep a suspended, expired, or
 * unlicensed emission-testing center online.
 */
@Service
public class CenterAccessService {

    private final JdbcTemplate jdbc;

    public CenterAccessService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public boolean isEligible(UUID tenantId) {
        Boolean eligible = jdbc.queryForObject("""
                SELECT EXISTS (
                    SELECT 1
                    FROM center_authorizations center_authorization
                    WHERE center_authorization.tenant_id = ?
                      AND center_authorization.authorization_status = 'ACTIVE'
                      AND (center_authorization.authorization_expires_at IS NULL
                           OR center_authorization.authorization_expires_at > now())
                )
                AND EXISTS (
                    SELECT 1
                    FROM lanes lane
                    JOIN lane_credentials credential ON credential.lane_id = lane.id
                    WHERE lane.tenant_id = ?
                      AND lane.active = true
                      AND credential.active = true
                )
                """, Boolean.class, tenantId, tenantId);
        return Boolean.TRUE.equals(eligible);
    }

    public void requireEligible(UUID tenantId) {
        if (!isEligible(tenantId)) {
            throw new AuthException("Center access is inactive. An active center authorization and lane API key are required.");
        }
    }
}
