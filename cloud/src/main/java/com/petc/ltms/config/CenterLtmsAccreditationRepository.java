package com.petc.ltms.config;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;

/** Cloud-approved accreditation values used to build LTMS requests. */
@Repository
public class CenterLtmsAccreditationRepository {
    private final JdbcTemplate jdbc;

    public CenterLtmsAccreditationRepository(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public Optional<Accreditation> find(String tenantId) {
        List<Accreditation> rows = jdbc.query("""
                SELECT tenant_id::text, tesda_accr_no, tesda_exp_date, petc_accr_exp,
                       petc_auth_exp, revision, updated_at
                FROM center_ltms_accreditations WHERE tenant_id = ?::uuid
                """, (rs, row) -> new Accreditation(rs.getString(1), rs.getString(2),
                rs.getObject(3, LocalDate.class), rs.getObject(4, LocalDate.class),
                rs.getObject(5, LocalDate.class), rs.getInt(6), rs.getObject(7, OffsetDateTime.class)), tenantId);
        return rows.stream().findFirst();
    }

    public Optional<Accreditation> save(String tenantId, Draft draft, int expectedRevision, String actorId) {
        List<Accreditation> rows = jdbc.query("""
                INSERT INTO center_ltms_accreditations
                    (tenant_id, tesda_accr_no, tesda_exp_date, petc_accr_exp, petc_auth_exp, revision, updated_by)
                VALUES (?::uuid, ?, ?, ?, ?, 0, ?::uuid)
                ON CONFLICT (tenant_id) DO UPDATE SET
                    tesda_accr_no = EXCLUDED.tesda_accr_no, tesda_exp_date = EXCLUDED.tesda_exp_date,
                    petc_accr_exp = EXCLUDED.petc_accr_exp, petc_auth_exp = EXCLUDED.petc_auth_exp,
                    revision = center_ltms_accreditations.revision + 1, updated_at = now(), updated_by = EXCLUDED.updated_by
                WHERE center_ltms_accreditations.revision = ?
                RETURNING tenant_id::text, tesda_accr_no, tesda_exp_date, petc_accr_exp,
                          petc_auth_exp, revision, updated_at
                """, (rs, row) -> new Accreditation(rs.getString(1), rs.getString(2),
                rs.getObject(3, LocalDate.class), rs.getObject(4, LocalDate.class),
                rs.getObject(5, LocalDate.class), rs.getInt(6), rs.getObject(7, OffsetDateTime.class)),
                tenantId, draft.tesdaAccrNo(), draft.tesdaExpDate(), draft.petcAccrExp(), draft.petcAuthExp(), actorId,
                expectedRevision);
        return rows.stream().findFirst();
    }

    public record Draft(String tesdaAccrNo, LocalDate tesdaExpDate, LocalDate petcAccrExp, LocalDate petcAuthExp) { }
    public record Accreditation(String tenantId, String tesdaAccrNo, LocalDate tesdaExpDate,
                                LocalDate petcAccrExp, LocalDate petcAuthExp, int revision, OffsetDateTime updatedAt) { }
}
