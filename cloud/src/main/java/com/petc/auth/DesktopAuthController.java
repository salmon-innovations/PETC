package com.petc.auth;

import com.petc.ingest.CenterKeyValidator;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

/**
 * Authenticates a human operator for one commissioned desktop lane.
 * The lane credential establishes the center and lane; the user password then
 * proves the human identity. Neither value is accepted from the request body.
 */
@RestController
@RequestMapping("/api/desktop-auth")
public class DesktopAuthController {
    private final CenterKeyValidator centerKeys;
    private final UserRepository users;
    private final PasswordEncoder passwords;
    private final JdbcTemplate jdbc;

    public DesktopAuthController(CenterKeyValidator centerKeys, UserRepository users,
                                 PasswordEncoder passwords, JdbcTemplate jdbc) {
        this.centerKeys = centerKeys;
        this.users = users;
        this.passwords = passwords;
        this.jdbc = jdbc;
    }

    @PostMapping("/login")
    public DesktopUser login(@RequestHeader("X-Center-Key") String centerKey,
                             @Valid @RequestBody LoginRequest request) {
        var lane = centerKeys.validateContext(centerKey);
        var user = users.findByEmailAndTenantId(request.email().trim().toLowerCase(), UUID.fromString(lane.tenantId()))
                .orElseThrow(this::invalidCredentials);
        if (!user.isActive() || !passwords.matches(request.password(), user.getPasswordHash())) {
            throw invalidCredentials();
        }
        Boolean assignedToLane = jdbc.queryForObject("""
                SELECT EXISTS (
                    SELECT 1 FROM center_user_lane_assignments
                     WHERE user_id = ? AND lane_id = ?::uuid
                )
                """, Boolean.class, user.getId(), lane.laneId());
        if (!Boolean.TRUE.equals(assignedToLane)) {
            throw invalidCredentials();
        }
        return new DesktopUser(user.getId().toString(), user.getEmail(), user.getFullName(),
                user.getPrimaryRole(), lane.tenantId(), lane.laneId(), lane.laneNumber());
    }

    private ResponseStatusException invalidCredentials() {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid credentials");
    }

    record LoginRequest(@NotBlank @Email String email, @NotBlank String password) {}
    record DesktopUser(String id, String email, String fullName, String role,
                       String tenantId, String laneId, int laneNumber) {}
}
