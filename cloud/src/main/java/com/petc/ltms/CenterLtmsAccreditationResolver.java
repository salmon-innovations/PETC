package com.petc.ltms;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.petc.ltms.config.CenterLtmsAccreditationRepository;
import com.petc.ltms.config.CenterLtmsTechnicianRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;

/** Replaces untrusted desktop accreditation with the approved cloud record. */
@Component
public class CenterLtmsAccreditationResolver {
    private static final DateTimeFormatter LTMS_ACCREDITATION_TIMESTAMP = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss");
    private final CenterLtmsAccreditationRepository repository;
    private final CenterLtmsTechnicianRepository technicians;
    private final ObjectMapper mapper;
    private final Clock clock;

    @Autowired
    public CenterLtmsAccreditationResolver(CenterLtmsAccreditationRepository repository,
                                           CenterLtmsTechnicianRepository technicians, ObjectMapper mapper) {
        this(repository, technicians, mapper, Clock.system(java.time.ZoneId.of("Asia/Manila")));
    }

    CenterLtmsAccreditationResolver(CenterLtmsAccreditationRepository repository, CenterLtmsTechnicianRepository technicians,
                                    ObjectMapper mapper, Clock clock) {
        this.repository = repository; this.technicians = technicians; this.mapper = mapper; this.clock = clock;
    }

    public JsonNode apply(String tenantId, JsonNode canonical) {
        if (canonical == null || !canonical.isObject()) throw new IllegalArgumentException("Submission payload is not a JSON object");
        var accreditation = repository.find(tenantId).orElseThrow(() -> blocked("Accreditation is not configured for this center"));
        String technicianId = canonical.path("technician").path("technicianId").asText("");
        if (technicianId.isBlank()) throw blocked("Select an approved technician");
        var technician = technicians.findActive(tenantId, technicianId)
                .orElseThrow(() -> blocked("Selected technician is not active for this center"));
        LocalDate today = LocalDate.now(clock);
        if (!technician.tesdaExpDate().isAfter(today)) throw blocked("Selected technician TESDA credential is expired");
        if (!accreditation.petcAccrExp().isAfter(today)) throw blocked("Accreditation center certificate is expired");
        if (!accreditation.petcAuthExp().isAfter(today)) throw blocked("Accreditation DOTr authorization is expired");
        ObjectNode trusted = ((ObjectNode) canonical).deepCopy();
        trusted.remove("accreditation");
        ObjectNode block = mapper.createObjectNode();
        block.put("tesda_accr_no", technician.tesdaAccrNo());
        // LTMS validates these certificate expiry values as local timestamps,
        // not ISO dates. The portal stores a date; midnight is the only
        // invented component at this outbound protocol boundary.
        block.put("tesda_exp_date", ltmsTimestamp(technician.tesdaExpDate()));
        block.put("petc_accr_exp", ltmsTimestamp(accreditation.petcAccrExp()));
        block.put("petc_auth_exp", ltmsTimestamp(accreditation.petcAuthExp()));
        trusted.set("accreditation", block);
        return trusted;
    }

    private static IllegalArgumentException blocked(String reason) {
        return new IllegalArgumentException("LTMS upload blocked: " + reason + ". Update LTMS accreditation settings.");
    }

    private static String ltmsTimestamp(LocalDate date) {
        return date.atStartOfDay().format(LTMS_ACCREDITATION_TIMESTAMP);
    }
}
