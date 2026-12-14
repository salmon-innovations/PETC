package com.petc.submissions;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.petc.irds.IrdsEvidenceLoader;
import com.petc.irds.IrdsRecordMapper;
import com.petc.ltms.config.CenterLtmsTechnicianRepository;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** Checks IRDS-required data and evidence before a CEC is filed with LTMS. */
@Component
public final class IrdsSubmissionPreparation {
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final IrdsEvidenceLoader evidence;
    private final CenterLtmsTechnicianRepository technicians;
    private final IrdsRecordMapper recordMapper = new IrdsRecordMapper();

    public IrdsSubmissionPreparation(JdbcTemplate jdbc, ObjectMapper json, IrdsEvidenceLoader evidence,
                                     CenterLtmsTechnicianRepository technicians) {
        this.jdbc = jdbc;
        this.json = json;
        this.evidence = evidence;
        this.technicians = technicians;
    }

    public void preflight(SubmissionService.PendingSubmission submission) {
        try {
            var rows = jdbc.query("""
                    SELECT t.name, c.petc_code, l.id::text, l.lane_number,
                           (SELECT count(*) FROM lanes active_lane
                             WHERE active_lane.tenant_id = t.id AND active_lane.active)
                      FROM submissions s
                      JOIN tenants t ON t.id = s.tenant_id
                      JOIN ltms_center_configs c ON c.tenant_id = t.id
                           AND c.center_id = s.center_id AND c.enabled
                      JOIN lanes l ON l.id = s.lane_id AND l.tenant_id = t.id
                     WHERE s.id = ?::uuid AND s.tenant_id = ?::uuid
                    """, (rs, row) -> new CenterMetadata(rs.getString(1), rs.getString(2),
                    rs.getString(3), rs.getInt(4), rs.getInt(5)),
                    submission.id(), submission.tenantId());
            if (rows.size() != 1) throw new IllegalArgumentException("IRDS center metadata is unavailable");
            var center = rows.getFirst();
            var payload = trustedTechnicianPayload(submission.tenantId(), json.readTree(submission.payloadJson()));
            var jpeg = evidence.load(submission.tenantId(), center.laneId(), submission.testId(),
                    payload.path("irdsEvidence"));
            var trusted = new IrdsRecordMapper.TrustedMetadata(906L, null, center.name(),
                    fiveDigitCode(center.petcCode()), Integer.toString(center.laneCount()),
                    Integer.toString(center.laneNumber()), null, null, "preflight.jpg");
            recordMapper.preflight(payload, trusted, jpeg);
        } catch (IllegalArgumentException problem) {
            // These messages are produced by our field/evidence validation and
            // safely tell the operator what configuration or capture to fix.
            throw new IllegalArgumentException("IRDS preflight failed: " + problem.getMessage(), problem);
        } catch (Exception problem) {
            // No LTMS request has been made. Keep secrets, object keys, and SQL details out of status.
            throw new IllegalArgumentException("IRDS data or evidence is not ready for upload", problem);
        }
    }

    private ObjectNode trustedTechnicianPayload(String tenantId, com.fasterxml.jackson.databind.JsonNode source) {
        if (source == null || !source.isObject()) throw new IllegalArgumentException("IRDS payload is invalid");
        ObjectNode payload = ((ObjectNode) source).deepCopy();
        if (!payload.path("technician").isObject()) throw new IllegalArgumentException("Missing IRDS technician");
        ObjectNode technician = (ObjectNode) payload.path("technician");
        String technicianId = technician.path("technicianId").asText("");
        if (technicianId.isBlank()) throw new IllegalArgumentException("Select an approved technician");
        var approved = technicians.findActive(tenantId, technicianId)
                .orElseThrow(() -> new IllegalArgumentException("Selected technician is not active for this center"));
        technician.put("technicianName", approved.fullName());
        technician.put("tesdaCertNo", approved.tesdaAccrNo());
        return payload;
    }

    public static String fiveDigitCode(String value) {
        if (value == null || !value.matches("[0-9]{1,5}")) {
            throw new IllegalArgumentException("IRDS PETC code is invalid");
        }
        return "%05d".formatted(Integer.parseInt(value));
    }

    private record CenterMetadata(String name, String petcCode, String laneId,
                                  int laneNumber, int laneCount) {}
}
