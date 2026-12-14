package com.petc.ltms.config;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

/** Trusted technician identities and TESDA credentials for one center. */
@Repository
public class CenterLtmsTechnicianRepository {
    private final JdbcTemplate jdbc;
    public CenterLtmsTechnicianRepository(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public List<Technician> list(String tenantId, boolean activeOnly) {
        return jdbc.query("""
                SELECT id::text, full_name, tesda_accr_no, tesda_exp_date, active
                  FROM center_ltms_technicians
                 WHERE tenant_id = ?::uuid AND (? = false OR active = true)
                 ORDER BY lower(full_name)
                """, (rs, row) -> new Technician(rs.getString(1), rs.getString(2), rs.getString(3),
                rs.getObject(4, LocalDate.class), rs.getBoolean(5)), tenantId, activeOnly);
    }

    public Optional<Technician> findActive(String tenantId, String id) {
        return jdbc.query("""
                SELECT id::text, full_name, tesda_accr_no, tesda_exp_date, active
                  FROM center_ltms_technicians
                 WHERE tenant_id = ?::uuid AND id = ?::uuid AND active = true
                """, (rs, row) -> new Technician(rs.getString(1), rs.getString(2), rs.getString(3),
                rs.getObject(4, LocalDate.class), rs.getBoolean(5)), tenantId, id).stream().findFirst();
    }

    public Technician create(String tenantId, Draft draft, String actorId) {
        return jdbc.queryForObject("""
                INSERT INTO center_ltms_technicians (tenant_id, full_name, tesda_accr_no, tesda_exp_date, updated_by)
                VALUES (?::uuid, ?, ?, ?, ?::uuid)
                RETURNING id::text, full_name, tesda_accr_no, tesda_exp_date, active
                """, (rs, row) -> new Technician(rs.getString(1), rs.getString(2), rs.getString(3),
                rs.getObject(4, LocalDate.class), rs.getBoolean(5)),
                tenantId, draft.fullName(), draft.tesdaAccrNo(), draft.tesdaExpDate(), actorId);
    }

    public Optional<Technician> update(String tenantId, String id, Draft draft, boolean active, String actorId) {
        return jdbc.query("""
                UPDATE center_ltms_technicians SET full_name = ?, tesda_accr_no = ?, tesda_exp_date = ?,
                    active = ?, updated_by = ?::uuid, updated_at = now()
                 WHERE tenant_id = ?::uuid AND id = ?::uuid
                 RETURNING id::text, full_name, tesda_accr_no, tesda_exp_date, active
                """, (rs, row) -> new Technician(rs.getString(1), rs.getString(2), rs.getString(3),
                rs.getObject(4, LocalDate.class), rs.getBoolean(5)), draft.fullName(), draft.tesdaAccrNo(),
                draft.tesdaExpDate(), active, actorId, tenantId, id).stream().findFirst();
    }

    public record Draft(String fullName, String tesdaAccrNo, LocalDate tesdaExpDate) { }
    public record Technician(String id, String fullName, String tesdaAccrNo, LocalDate tesdaExpDate, boolean active) { }
}
