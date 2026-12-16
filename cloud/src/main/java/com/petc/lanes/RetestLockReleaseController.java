package com.petc.lanes;

import com.petc.audit.AuditService;
import com.petc.auth.JwtAuthFilter.PetcUserPrincipal;
import com.petc.ingest.CenterKeyValidator;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.OffsetDateTime;
import java.util.Map;

/** Super-admin, lane-bound exceptions to the one-hour failed-test retest lock. */
@RestController
public class RetestLockReleaseController {
    private static final int RELEASE_MINUTES = 15;

    private final JdbcTemplate jdbc;
    private final CenterKeyValidator keys;
    private final AuditService audit;

    public RetestLockReleaseController(JdbcTemplate jdbc, CenterKeyValidator keys, AuditService audit) {
        this.jdbc = jdbc;
        this.keys = keys;
        this.audit = audit;
    }

    @PostMapping("/api/settings/retest-lock-releases")
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public ReleaseResponse issue(@Valid @RequestBody IssueRequest request,
                                 @AuthenticationPrincipal PetcUserPrincipal principal) {
        String plate = normalizePlate(request.plateNumber());
        var lane = jdbc.query("""
                SELECT id::text AS lane_id, tenant_id::text AS tenant_id
                  FROM lanes WHERE id = ?::uuid AND tenant_id = ?::uuid
                """, (rs, row) -> new LaneIdentity(rs.getString("lane_id"), rs.getString("tenant_id")),
                request.laneId(), request.tenantId());
        if (lane.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Lane does not belong to the selected center");

        OffsetDateTime expiresAt = OffsetDateTime.now().plusMinutes(RELEASE_MINUTES);
        String id = jdbc.queryForObject("""
                INSERT INTO retest_lock_releases (tenant_id, lane_id, plate_number, reason, issued_by, expires_at)
                VALUES (?::uuid, ?::uuid, ?, ?, ?::uuid, ?) RETURNING id::text
                """, String.class, request.tenantId(), request.laneId(), plate, request.reason().trim(),
                principal.userId(), expiresAt);
        audit.recordSuperAdmin(principal.userId(), principal.email(), request.tenantId(),
                "RETEST_LOCK_RELEASE_ISSUED", "retest_lock_release", id,
                Map.of("laneId", request.laneId(), "plateNumber", plate, "reason", request.reason().trim(),
                        "expiresAt", expiresAt.toString()));
        return new ReleaseResponse(id, plate, request.laneId(), expiresAt);
    }

    @PostMapping("/api/lanes/me/retest-lock-releases/{plateNumber}/consume")
    @Transactional
    public Map<String, Boolean> consume(@RequestHeader("X-Center-Key") String centerKey,
                                        @RequestHeader(value = "X-PETC-Device-Id", required = false) String deviceId,
                                        @PathVariable String plateNumber) {
        var context = keys.validateContext(centerKey);
        String plate = normalizePlate(plateNumber);
        var ids = jdbc.query("""
                WITH candidate AS (
                    SELECT id FROM retest_lock_releases
                     WHERE tenant_id = ?::uuid AND lane_id = ?::uuid AND plate_number = ?
                       AND consumed_at IS NULL AND expires_at > now()
                     ORDER BY created_at DESC FOR UPDATE SKIP LOCKED LIMIT 1
                )
                UPDATE retest_lock_releases r
                   SET consumed_at = now(), consumed_device_id = ?
                  FROM candidate c WHERE r.id = c.id
                RETURNING r.id::text
                """, (rs, row) -> rs.getString(1), context.tenantId(), context.laneId(), plate, deviceId);
        if (ids.isEmpty()) return Map.of("released", false);
        audit.recordSystem(context.tenantId(), "RETEST_LOCK_RELEASE_CONSUMED", "retest_lock_release", ids.getFirst(),
                Map.of("laneId", context.laneId(), "plateNumber", plate));
        return Map.of("released", true);
    }

    private static String normalizePlate(String plate) {
        String normalized = plate == null ? "" : plate.replaceAll("[^A-Za-z0-9]", "").toUpperCase();
        if (normalized.length() < 3 || normalized.length() > 16) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a valid plate number");
        }
        return normalized;
    }

    public record IssueRequest(@NotBlank String tenantId, @NotBlank String laneId,
                               @NotBlank @Size(max = 16) String plateNumber,
                               @NotBlank @Size(min = 8, max = 500) String reason) { }
    public record ReleaseResponse(String id, String plateNumber, String laneId, OffsetDateTime expiresAt) { }
    private record LaneIdentity(String laneId, String tenantId) { }
}
