package com.petc.ltms;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;

/** Atomically allocates the center-owned CEC number required by LTMS. */
@Service
public class LtmsCecNumberAllocator {
    private static final ZoneId PHILIPPINE_TIME = ZoneId.of("Asia/Manila");

    private final JdbcTemplate jdbc;
    private final Clock clock;
    @Autowired
    public LtmsCecNumberAllocator(JdbcTemplate jdbc) {
        this(jdbc, Clock.systemUTC());
    }

    LtmsCecNumberAllocator(JdbcTemplate jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /**
     * Builds the center CEC from the operator-entered OR number.
     * Format: YYYY + five-digit PETC code + 0 + OR number.
     */
    public Allocation format(String petcCode, String manualOrNumber) {
        int year = ZonedDateTime.now(clock).withZoneSameInstant(PHILIPPINE_TIME).getYear();
        return format(year, petcCode, manualOrNumber);
    }

    /**
     * Returns the number already assigned to a submission, or allocates and
     * stores one exactly once while holding the submission row lock.
     */
    @Transactional
    public Allocation allocateForSubmission(String submissionId, String tenantId, String petcCode, String manualOrNumber) {
        List<String> existing = jdbc.query("""
                SELECT cec_number
                  FROM submissions
                 WHERE id = ?::uuid AND tenant_id = ?::uuid
                 FOR UPDATE
                """, (rs, row) -> rs.getString("cec_number"), submissionId, tenantId);
        if (existing.isEmpty()) {
            throw new IllegalArgumentException("Submission does not belong to the specified tenant");
        }
        String current = existing.getFirst();
        if (current != null && !current.isBlank()) {
            return new Allocation(current, orPart(current, petcCode));
        }

        Allocation allocation = format(petcCode, manualOrNumber);
        List<String> heldBy = jdbc.query("""
                SELECT id::text
                  FROM submissions
                 WHERE tenant_id = ?::uuid AND cec_number = ? AND id <> ?::uuid
                 FOR UPDATE
                """, (rs, row) -> rs.getString(1), tenantId, allocation.cecNumber(), submissionId);
        if (!heldBy.isEmpty()) throw new DuplicateCecNumberException(allocation.cecNumber());

        int updated;
        try {
            updated = jdbc.update("""
                    UPDATE submissions
                       SET cec_number = ?
                     WHERE id = ?::uuid AND tenant_id = ?::uuid AND cec_number IS NULL
                    """, allocation.cecNumber(), submissionId, tenantId);
        } catch (DataIntegrityViolationException duplicate) {
            // The lookup above gives operators a clear answer in normal cases.
            // Keep the database's unique index as the race-safe final guard.
            if (isCecUniquenessViolation(duplicate)) {
                throw new DuplicateCecNumberException(allocation.cecNumber(), duplicate);
            }
            throw duplicate;
        }
        if (updated != 1) throw new IllegalStateException("Unable to persist the allocated LTMS CEC number");
        return allocation;
    }

    private static boolean isCecUniquenessViolation(Throwable error) {
        for (Throwable cause = error; cause != null; cause = cause.getCause()) {
            if (cause instanceof java.sql.SQLException sql
                    && "23505".equals(sql.getSQLState())
                    && String.valueOf(sql.getMessage()).contains("submissions_tenant_cec_number_unique")) {
                return true;
            }
        }
        return false;
    }

    static Allocation format(int year, String petcCode, String manualOrNumber) {
        if (year < 2000 || year > 9999) throw new IllegalArgumentException("CEC year is invalid");
        String normalizedCode = petcCode == null ? "" : petcCode.trim();
        if (!normalizedCode.matches("\\d{1,5}")) {
            throw new IllegalArgumentException("LTMS PETC code must contain one to five digits");
        }
        normalizedCode = String.format("%05d", Integer.parseInt(normalizedCode));
        String orNumber = manualOrNumber == null ? "" : manualOrNumber.trim();
        if (!orNumber.matches("[0-9]{1,10}")) {
            throw new IllegalArgumentException("CEC OR number must contain 1 to 10 digits");
        }
        return new Allocation(year + normalizedCode + "0" + orNumber, orNumber);
    }

    private static String orPart(String cecNumber, String petcCode) {
        String normalizedCode = petcCode == null ? "" : petcCode.trim();
        if (!normalizedCode.matches("\\d{1,5}")) return "";
        normalizedCode = String.format("%05d", Integer.parseInt(normalizedCode));
        String marker = normalizedCode + "0";
        int markerStart = cecNumber.indexOf(marker, 4);
        return markerStart < 0 ? "" : cecNumber.substring(markerStart + marker.length());
    }

    public record Allocation(String cecNumber, String orNumber) { }

    /** A center cannot reuse an OR-derived CEC while any prior submission holds it. */
    public static final class DuplicateCecNumberException extends IllegalArgumentException {
        private final String cecNumber;

        DuplicateCecNumberException(String cecNumber) {
            this(cecNumber, null);
        }

        DuplicateCecNumberException(String cecNumber, Throwable cause) {
            super("This OR number already has a CEC for this center. Find and reconcile the existing submission; do not re-upload.", cause);
            this.cecNumber = cecNumber;
        }

        public String cecNumber() {
            return cecNumber;
        }
    }
}
