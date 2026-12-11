package com.petc.hardware;

import com.petc.audit.AuditService;
import com.petc.auth.JwtAuthFilter;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.util.Base64;
import java.util.Map;

@RestController
@RequestMapping("/api/hardware-lock")
public class HardwareLockController {
    private final JdbcTemplate jdbc; private final PasswordEncoder encoder; private final HardwareLockService locks; private final AuditService audit; private final SecureRandom random = new SecureRandom();
    public HardwareLockController(JdbcTemplate jdbc, PasswordEncoder encoder, HardwareLockService locks, AuditService audit) { this.jdbc=jdbc; this.encoder=encoder; this.locks=locks; this.audit=audit; }
    @PostMapping("/lanes/{laneId}/unlock-keys") @PreAuthorize("hasRole('SUPER_ADMIN')") @Transactional
    public IssuedUnlockKey issue(@PathVariable String laneId, @AuthenticationPrincipal JwtAuthFilter.PetcUserPrincipal actor) {
        var tenantId = jdbc.query("SELECT tenant_id::text FROM lanes WHERE id = ?::uuid", rs -> rs.next() ? rs.getString(1) : null, laneId);
        if (tenantId == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No such lane");
        String key = generate(); OffsetDateTime expires = OffsetDateTime.now().plusDays(7);
        jdbc.update("UPDATE petc_hardware_unlock_codes SET used_at = now() WHERE lane_id = ?::uuid AND used_at IS NULL", laneId);
        jdbc.update("INSERT INTO petc_hardware_unlock_codes (lane_id, code_hash, expires_at, issued_by_super_admin_id) VALUES (?::uuid, ?, ?, ?::uuid)", laneId, encoder.encode(key), expires, actor.userId());
        audit.recordSuperAdmin(actor.userId(), actor.email(), tenantId, "HARDWARE_UNLOCK_KEY_ISSUED", "lane", laneId, Map.of("expiresAt", expires.toString()));
        return new IssuedUnlockKey(key, expires);
    }
    @PostMapping("/unlock") @Transactional
    public Map<String, Boolean> unlock(@RequestHeader("X-Center-Key") String centerKey, @Valid @RequestBody UnlockRequest request) {
        locks.unlock(centerKey, request.deviceFingerprint(), request.unlockKey()); return Map.of("unlocked", true);
    }
    private String generate() { byte[] value = new byte[24]; random.nextBytes(value); return "PETC-UNLOCK-" + Base64.getUrlEncoder().withoutPadding().encodeToString(value); }
    public record UnlockRequest(@NotBlank String deviceFingerprint, @NotBlank String unlockKey) {}
    public record IssuedUnlockKey(String unlockKey, OffsetDateTime expiresAt) {}
}
