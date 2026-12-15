package com.petc.admin;

import com.petc.audit.AuditService;
import com.petc.auth.CenterAccessService;
import com.petc.auth.JwtAuthFilter;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Super-admin provisioning for human accounts belonging to one PETC center. */
@RestController
@RequestMapping("/api/tenants/{tenantId}/users")
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class CenterUsersController {

    private static final List<String> ALLOWED_ROLES = List.of("operator", "cashier", "manager", "tenant_admin");

    private final JdbcTemplate jdbc;
    private final PasswordEncoder passwordEncoder;
    private final CenterAccessService centerAccess;
    private final AuditService audit;

    public CenterUsersController(JdbcTemplate jdbc, PasswordEncoder passwordEncoder,
                                 CenterAccessService centerAccess, AuditService audit) {
        this.jdbc = jdbc;
        this.passwordEncoder = passwordEncoder;
        this.centerAccess = centerAccess;
        this.audit = audit;
    }

    @GetMapping
    public CenterUsersResponse list(@PathVariable UUID tenantId) {
        requireCenter(tenantId);
        return new CenterUsersResponse(centerAccess.isEligible(tenantId), jdbc.query("""
                SELECT u.id::text AS id, u.email, u.full_name, u.active, u.created_at, u.last_login_at,
                       assignment.lane_id::text AS lane_id, lane.lane_number,
                       COALESCE(string_agg(r.name, ',' ORDER BY r.name), '') AS roles
                FROM users u
                LEFT JOIN user_roles ur ON ur.user_id = u.id
                LEFT JOIN roles r ON r.id = ur.role_id
                LEFT JOIN center_user_lane_assignments assignment ON assignment.user_id = u.id
                LEFT JOIN lanes lane ON lane.id = assignment.lane_id
                WHERE u.tenant_id = ?
                GROUP BY u.id, u.email, u.full_name, u.active, u.created_at, u.last_login_at, assignment.lane_id, lane.lane_number
                ORDER BY lower(u.full_name), lower(u.email)
                """, (rs, row) -> new CenterUserResponse(
                        rs.getString("id"), rs.getString("email"), rs.getString("full_name"),
                        rs.getBoolean("active"), splitRoles(rs.getString("roles")), rs.getString("lane_id"),
                        rs.getObject("lane_number", Integer.class),
                        rs.getObject("created_at", OffsetDateTime.class),
                        rs.getObject("last_login_at", OffsetDateTime.class)), tenantId));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public CenterUserResponse create(@PathVariable UUID tenantId, @Valid @RequestBody CreateUserRequest req,
                                     @AuthenticationPrincipal JwtAuthFilter.PetcUserPrincipal actor) {
        requireCenter(tenantId);
        requireEligibleForProvisioning(tenantId);
        String role = validatedRole(req.role());
        ActiveLane lane = requireActiveLane(tenantId, req.laneId());
        String email = req.email().trim().toLowerCase();
        String fullName = req.fullName().trim();
        try {
            String userId = jdbc.queryForObject("""
                    INSERT INTO users (tenant_id, email, password_hash, full_name, active)
                    VALUES (?, ?, ?, ?, true) RETURNING id::text
                    """, String.class, tenantId, email, passwordEncoder.encode(req.temporaryPassword()), fullName);
            assignSingleRole(UUID.fromString(userId), role);
            assignLane(UUID.fromString(userId), lane.id());
            audit.recordSuperAdmin(actor.userId(), actor.email(), tenantId.toString(), "CENTER_USER_CREATED",
                    "user", userId, Map.of("email", email, "role", role));
            return new CenterUserResponse(userId, email, fullName, true, List.of(role), lane.id(), lane.number(), OffsetDateTime.now(), null);
        } catch (org.springframework.dao.DuplicateKeyException ex) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "That email already has an account for this center");
        }
    }

    @PutMapping("/{userId}")
    @Transactional
    public CenterUserResponse update(@PathVariable UUID tenantId, @PathVariable UUID userId,
                                     @Valid @RequestBody UpdateUserRequest req,
                                     @AuthenticationPrincipal JwtAuthFilter.PetcUserPrincipal actor) {
        requireCenter(tenantId);
        if (req.active() != null && req.active() && !centerAccess.isEligible(tenantId)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Cannot activate a user until this center has an active authorization and lane API key");
        }
        requireUserInCenter(tenantId, userId);
        if (req.active() != null) {
            jdbc.update("UPDATE users SET active = ? WHERE id = ? AND tenant_id = ?", req.active(), userId, tenantId);
        }
        if (req.role() != null) assignSingleRole(userId, validatedRole(req.role()));
        if (req.laneId() != null) assignLane(userId, requireActiveLane(tenantId, req.laneId()).id());
        audit.recordSuperAdmin(actor.userId(), actor.email(), tenantId.toString(), "CENTER_USER_UPDATED",
                "user", userId.toString(), Map.of("active", String.valueOf(req.active()), "role", String.valueOf(req.role())));
        return user(tenantId, userId);
    }

    @PostMapping("/{userId}/reset-password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void resetPassword(@PathVariable UUID tenantId, @PathVariable UUID userId,
                              @Valid @RequestBody ResetPasswordRequest req,
                              @AuthenticationPrincipal JwtAuthFilter.PetcUserPrincipal actor) {
        requireCenter(tenantId);
        requireEligibleForProvisioning(tenantId);
        requireUserInCenter(tenantId, userId);
        jdbc.update("UPDATE users SET password_hash = ? WHERE id = ? AND tenant_id = ?",
                passwordEncoder.encode(req.temporaryPassword()), userId, tenantId);
        jdbc.update("UPDATE refresh_tokens SET revoked = true WHERE user_id = ?", userId);
        audit.recordSuperAdmin(actor.userId(), actor.email(), tenantId.toString(), "CENTER_USER_PASSWORD_RESET",
                "user", userId.toString(), Map.of());
    }

    private void requireCenter(UUID tenantId) {
        Boolean exists = jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM tenants WHERE id = ?)", Boolean.class, tenantId);
        if (!Boolean.TRUE.equals(exists)) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Center not found");
    }

    private void requireUserInCenter(UUID tenantId, UUID userId) {
        Boolean exists = jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM users WHERE id = ? AND tenant_id = ?)",
                Boolean.class, userId, tenantId);
        if (!Boolean.TRUE.equals(exists)) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Center user not found");
    }

    private void requireEligibleForProvisioning(UUID tenantId) {
        if (!centerAccess.isEligible(tenantId)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Center access is inactive. An active center authorization and lane API key are required.");
        }
    }

    private void assignSingleRole(UUID userId, String role) {
        jdbc.update("DELETE FROM user_roles WHERE user_id = ?", userId);
        jdbc.update("INSERT INTO user_roles (user_id, role_id) SELECT ?, id FROM roles WHERE name = ?", userId, role);
    }

    private void assignLane(UUID userId, String laneId) {
        jdbc.update("""
                INSERT INTO center_user_lane_assignments (user_id, lane_id) VALUES (?, ?::uuid)
                ON CONFLICT (user_id) DO UPDATE SET lane_id = EXCLUDED.lane_id, assigned_at = now()
                """, userId, laneId);
    }

    private ActiveLane requireActiveLane(UUID tenantId, String laneId) {
        var rows = jdbc.query("""
                SELECT id::text, lane_number FROM lanes
                 WHERE id = ?::uuid AND tenant_id = ? AND active = true
                """, (rs, row) -> new ActiveLane(rs.getString(1), rs.getInt(2)), laneId, tenantId);
        if (rows.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Choose an active lane for this operator account");
        }
        return rows.getFirst();
    }

    private CenterUserResponse user(UUID tenantId, UUID userId) {
        return jdbc.queryForObject("""
                SELECT u.id::text AS id, u.email, u.full_name, u.active, u.created_at, u.last_login_at,
                       assignment.lane_id::text AS lane_id, lane.lane_number,
                       COALESCE(string_agg(r.name, ',' ORDER BY r.name), '') AS roles
                FROM users u LEFT JOIN user_roles ur ON ur.user_id = u.id LEFT JOIN roles r ON r.id = ur.role_id
                LEFT JOIN center_user_lane_assignments assignment ON assignment.user_id = u.id
                LEFT JOIN lanes lane ON lane.id = assignment.lane_id
                WHERE u.id = ? AND u.tenant_id = ?
                GROUP BY u.id, u.email, u.full_name, u.active, u.created_at, u.last_login_at, assignment.lane_id, lane.lane_number
                """, (rs, row) -> new CenterUserResponse(rs.getString("id"), rs.getString("email"),
                rs.getString("full_name"), rs.getBoolean("active"), splitRoles(rs.getString("roles")),
                rs.getString("lane_id"), rs.getObject("lane_number", Integer.class),
                rs.getObject("created_at", OffsetDateTime.class),
                rs.getObject("last_login_at", OffsetDateTime.class)), userId, tenantId);
    }

    private static String validatedRole(String role) {
        if (!ALLOWED_ROLES.contains(role)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported center role");
        return role;
    }

    private static List<String> splitRoles(String roles) { return roles.isBlank() ? List.of() : List.of(roles.split(",")); }

    public record CenterUsersResponse(boolean eligible, List<CenterUserResponse> users) {}
    private record ActiveLane(String id, int number) {}
    public record CenterUserResponse(String id, String email, String fullName, boolean active, List<String> roles,
                                     String laneId, Integer laneNumber, OffsetDateTime createdAt, OffsetDateTime lastLoginAt) {}
    public record CreateUserRequest(@NotBlank @Email String email, @NotBlank @Size(min = 2, max = 120) String fullName,
                                    @NotBlank @Size(min = 12, max = 128) String temporaryPassword,
                                    @NotBlank @Pattern(regexp = "operator|cashier|manager|tenant_admin") String role,
                                    @NotBlank String laneId) {}
    public record UpdateUserRequest(Boolean active, @Pattern(regexp = "operator|cashier|manager|tenant_admin") String role, String laneId) {}
    public record ResetPasswordRequest(@NotBlank @Size(min = 12, max = 128) String temporaryPassword) {}
}
