package com.petc.hardware;

import com.petc.auth.AuthException;
import com.petc.ingest.CenterKeyValidator;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

/** Server-side lane/device binding. The fingerprint is already SHA-256 hashed by the desktop. */
@Service
public class HardwareLockService {
    private final JdbcTemplate jdbc;
    private final PasswordEncoder encoder;
    private final CenterKeyValidator keys;

    public HardwareLockService(JdbcTemplate jdbc, PasswordEncoder encoder, CenterKeyValidator keys) {
        this.jdbc = jdbc; this.encoder = encoder; this.keys = keys;
    }

    @Transactional
    public void requireBoundDevice(String centerKey, String fingerprint) {
        var context = keys.validateContext(centerKey);
        if (!isHardwareLockRequired(context.laneId())) return;
        validateFingerprint(fingerprint);
        List<String> bound = jdbc.query("SELECT device_fingerprint_hash FROM petc_hardware_locks WHERE lane_id = ?::uuid FOR UPDATE",
                (rs, row) -> rs.getString(1), context.laneId());
        if (bound.isEmpty()) {
            jdbc.update("INSERT INTO petc_hardware_locks (lane_id, device_fingerprint_hash) VALUES (?::uuid, ?)", context.laneId(), fingerprint);
        } else if (!fingerprint.equals(bound.getFirst())) {
            throw new AuthException("This PETC lane is hardware-locked to another approved workstation. Enter a current support unlock key.");
        }
    }

    @Transactional
    public void unlock(String centerKey, String fingerprint, String recoveryCode) {
        var context = keys.validateContext(centerKey);
        if (!isHardwareLockRequired(context.laneId())) throw new ResponseStatusException(HttpStatus.CONFLICT, "Hardware lock is not enabled for this lane");
        validateFingerprint(fingerprint);
        var rows = jdbc.queryForList("""
                SELECT id::text, code_hash FROM petc_hardware_unlock_codes
                 WHERE lane_id = ?::uuid AND used_at IS NULL AND expires_at > now()
                 ORDER BY created_at DESC FOR UPDATE
                """, context.laneId());
        String codeId = rows.stream().filter(row -> encoder.matches(recoveryCode, (String) row.get("code_hash")))
                .map(row -> (String) row.get("id")).findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN, "The support unlock key is invalid or expired"));
        jdbc.update("UPDATE petc_hardware_unlock_codes SET used_at = now() WHERE id = ?::uuid", codeId);
        jdbc.update("""
                INSERT INTO petc_hardware_locks (lane_id, device_fingerprint_hash, bound_at, updated_at)
                VALUES (?::uuid, ?, now(), now())
                ON CONFLICT (lane_id) DO UPDATE SET device_fingerprint_hash = EXCLUDED.device_fingerprint_hash, updated_at = now()""",
                context.laneId(), fingerprint);
    }

    private boolean isHardwareLockRequired(String laneId) {
        Boolean required = jdbc.queryForObject("""
                SELECT lc.hardware_lock_required FROM lane_credentials lc
                WHERE lc.lane_id = ?::uuid AND lc.active = true""", Boolean.class, laneId);
        return Boolean.TRUE.equals(required);
    }
    private static void validateFingerprint(String value) {
        if (value == null || !value.matches("[a-f0-9]{64}")) throw new AuthException("Missing or malformed PETC workstation identity");
    }
}
