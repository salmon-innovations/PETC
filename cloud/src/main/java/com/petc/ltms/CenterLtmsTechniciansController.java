package com.petc.ltms;

import com.petc.ingest.CenterKeyValidator;
import com.petc.ltms.config.CenterLtmsTechnicianRepository;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/** Read-only directory for a commissioned workstation. */
@RestController
public class CenterLtmsTechniciansController {
    private final CenterKeyValidator keys;
    private final CenterLtmsTechnicianRepository technicians;

    public CenterLtmsTechniciansController(CenterKeyValidator keys, CenterLtmsTechnicianRepository technicians) {
        this.keys = keys; this.technicians = technicians;
    }

    @GetMapping("/api/ltms/technicians/me")
    public List<TechnicianOption> mine(@RequestHeader("X-Center-Key") String centerKey) {
        var center = keys.validateContext(centerKey);
        return technicians.list(center.tenantId(), true).stream()
                .map(t -> new TechnicianOption(t.id(), t.fullName(), t.tesdaAccrNo(), t.tesdaExpDate())).toList();
    }

    public record TechnicianOption(String id, String fullName, String tesdaCertNo, LocalDate tesdaExpDate) { }
}
