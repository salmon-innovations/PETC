package com.petc.ltms;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.petc.ltms.config.CenterLtmsAccreditationRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.LocalDate;

/** Replaces untrusted desktop accreditation with the approved cloud record. */
@Component
public class CenterLtmsAccreditationResolver {
    private final CenterLtmsAccreditationRepository repository;
    private final ObjectMapper mapper;
    private final Clock clock;

    @Autowired
    public CenterLtmsAccreditationResolver(CenterLtmsAccreditationRepository repository, ObjectMapper mapper) {
        this(repository, mapper, Clock.system(java.time.ZoneId.of("Asia/Manila")));
    }

    CenterLtmsAccreditationResolver(CenterLtmsAccreditationRepository repository, ObjectMapper mapper, Clock clock) {
        this.repository = repository; this.mapper = mapper; this.clock = clock;
    }

    public JsonNode apply(String tenantId, JsonNode canonical) {
        if (canonical == null || !canonical.isObject()) throw new IllegalArgumentException("Submission payload is not a JSON object");
        var accreditation = repository.find(tenantId).orElseThrow(() -> blocked("Accreditation is not configured for this center"));
        LocalDate today = LocalDate.now(clock);
        if (!accreditation.tesdaExpDate().isAfter(today)) throw blocked("Accreditation TESDA credential is expired");
        if (!accreditation.petcAccrExp().isAfter(today)) throw blocked("Accreditation center certificate is expired");
        if (!accreditation.petcAuthExp().isAfter(today)) throw blocked("Accreditation DOTr authorization is expired");
        ObjectNode trusted = ((ObjectNode) canonical).deepCopy();
        trusted.remove("accreditation");
        ObjectNode block = mapper.createObjectNode();
        block.put("tesda_accr_no", accreditation.tesdaAccrNo());
        block.put("tesda_exp_date", accreditation.tesdaExpDate().toString());
        block.put("petc_accr_exp", accreditation.petcAccrExp().toString());
        block.put("petc_auth_exp", accreditation.petcAuthExp().toString());
        trusted.set("accreditation", block);
        return trusted;
    }

    private static IllegalArgumentException blocked(String reason) {
        return new IllegalArgumentException("LTMS upload blocked: " + reason + ". Update LTMS accreditation settings.");
    }
}
