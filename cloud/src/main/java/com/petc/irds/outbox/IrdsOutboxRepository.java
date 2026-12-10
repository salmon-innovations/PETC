package com.petc.irds.outbox;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Durable acceptance snapshots. The caller enqueues inside the LTMS acceptance transaction. */
@Repository
public class IrdsOutboxRepository {
    private final JdbcTemplate jdbc;

    public IrdsOutboxRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** Idempotent for the same acceptance; fails if the acceptance snapshot is unavailable. */
    public void enqueue(String submissionId, int acceptanceSeq) {
        int inserted = jdbc.update("""
                INSERT INTO irds_outbox
                    (submission_id, acceptance_seq, tenant_id, center_id, lane_id,
                     test_id, cec_number, petc_name, petc_code, lane_number, lane_count,
                     accepted_at, canonical_payload)
                SELECT s.id, s.acceptance_seq, s.tenant_id, s.center_id, s.lane_id,
                       s.test_id, s.cec_number, t.name, c.petc_code, l.lane_number,
                       (SELECT count(*) FROM lanes active_lane
                         WHERE active_lane.tenant_id = s.tenant_id AND active_lane.active),
                       s.accepted_at, s.payload
                  FROM submissions s
                  JOIN tenants t ON t.id = s.tenant_id
                  JOIN ltms_center_configs c ON c.tenant_id = s.tenant_id
                       AND c.center_id = s.center_id
                  JOIN lanes l ON l.id = s.lane_id AND l.tenant_id = s.tenant_id
                 WHERE s.id = ?::uuid AND s.acceptance_seq = ?
                   AND s.accepted_at IS NOT NULL AND s.cec_number IS NOT NULL
                ON CONFLICT (submission_id, acceptance_seq) DO NOTHING
                """, submissionId, acceptanceSeq);
        if (inserted == 0) {
            Boolean exists = jdbc.queryForObject("""
                    SELECT EXISTS (SELECT 1 FROM irds_outbox
                                    WHERE submission_id = ?::uuid AND acceptance_seq = ?)
                    """, Boolean.class, submissionId, acceptanceSeq);
            if (!Boolean.TRUE.equals(exists)) {
                throw new IllegalStateException("Accepted submission snapshot is unavailable");
            }
        }
    }

    /** Claims each row once; only PENDING rows may be dispatched. */
    @Transactional
    public List<Claim> claimPending(int limit, int leaseSeconds) {
        if (limit < 1 || leaseSeconds < 1) throw new IllegalArgumentException("Positive limit and lease required");
        String token = UUID.randomUUID().toString();
        return jdbc.query("""
                WITH due AS (
                    SELECT submission_id, acceptance_seq FROM irds_outbox
                     WHERE state = 'PENDING'
                     ORDER BY created_at, submission_id, acceptance_seq
                     FOR UPDATE SKIP LOCKED LIMIT ?
                )
                UPDATE irds_outbox o
                   SET state = 'IN_FLIGHT', claim_token = ?::uuid,
                       claim_lease_until = now() + make_interval(secs => ?),
                       upload_started_at = COALESCE(o.upload_started_at, now()), updated_at = now()
                  FROM due
                 WHERE o.submission_id = due.submission_id AND o.acceptance_seq = due.acceptance_seq
                RETURNING o.submission_id::text, o.acceptance_seq, o.tenant_id::text,
                          o.center_id, o.lane_id::text, o.test_id, o.cec_number,
                          o.petc_name, o.petc_code, o.lane_number, o.lane_count,
                          o.accepted_at, o.upload_started_at, o.canonical_payload::text,
                          o.claim_token::text
                """, (rs, row) -> new Claim(rs.getString(1), rs.getInt(2), rs.getString(3),
                rs.getString(4), rs.getString(5), rs.getString(6), rs.getString(7),
                rs.getString(8), rs.getString(9), rs.getInt(10), rs.getInt(11),
                rs.getTimestamp(12).toInstant(), rs.getTimestamp(13).toInstant(),
                rs.getString(14), rs.getString(15)), limit, token, leaseSeconds);
    }

    /** An expired lease may have committed in MySQL and is never automatically replayed. */
    public int moveExpiredToReconciling() {
        return jdbc.update("""
                UPDATE irds_outbox SET state = 'RECONCILING', claim_token = NULL,
                       claim_lease_until = NULL, updated_at = now()
                 WHERE state = 'IN_FLIGHT' AND claim_lease_until <= now()
                """);
    }

    public boolean complete(Claim claim) { return finish(claim, "COMPLETED"); }
    public boolean requireReconciliation(Claim claim) { return finish(claim, "RECONCILING"); }
    public boolean requireAction(Claim claim) { return finish(claim, "ACTION_REQUIRED"); }

    private boolean finish(Claim claim, String state) {
        return jdbc.update("""
                UPDATE irds_outbox SET state = ?, claim_token = NULL,
                       claim_lease_until = NULL, updated_at = now()
                 WHERE submission_id = ?::uuid AND acceptance_seq = ?
                   AND state = 'IN_FLIGHT' AND claim_token = ?::uuid AND claim_lease_until > now()
                """, state, claim.submissionId(), claim.acceptanceSeq(), claim.claimToken()) == 1;
    }

    public record Claim(String submissionId, int acceptanceSeq, String tenantId, String centerId,
                        String laneId, String testId, String cecNumber, String petcName,
                        String petcCode, int laneNumber, int laneCount, Instant acceptedAt,
                        Instant uploadStartedAt, String canonicalPayload, String claimToken) {}
}
