package com.petc.admin;

import com.petc.audit.AuditService;
import com.petc.auth.JwtAuthFilter.PetcUserPrincipal;
import com.petc.ltms.config.LtmsOnboardingService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Operator-portal center (tenant) administration.
 *
 * Restricted to super admins: these endpoints read and create rows across every
 * tenant, which a tenant-scoped user must never be able to do.
 */
@RestController
@RequestMapping("/api/tenants")
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class TenantsController {

    private final JdbcTemplate jdbc;
    private final LtmsOnboardingService ltms;
    private final AuditService audit;

    public TenantsController(JdbcTemplate jdbc, LtmsOnboardingService ltms, AuditService audit) {
        this.jdbc = jdbc;
        this.ltms = ltms;
        this.audit = audit;
    }

    @GetMapping
    public List<CenterResponse> list() {
        return jdbc.query(
                """
                SELECT t.id::text          AS id,
                       t.slug              AS slug,
                       t.name              AS name,
                       (SELECT count(*) FROM lane_credentials lc
                         JOIN lanes l ON l.id = lc.lane_id
                         WHERE l.tenant_id = t.id AND l.active = true AND lc.active = true) AS active_licenses,
                       (SELECT count(*) FROM lanes l
                         WHERE l.tenant_id = t.id AND l.active = true) AS active_lane_count,
                       (SELECT max(s.created_at) FROM submissions s
                         WHERE s.tenant_id = t.id)                       AS last_sync
                FROM tenants t
                ORDER BY t.name
                """,
                (rs, rowNum) -> new CenterResponse(
                        rs.getString("id"),
                        rs.getString("slug"),
                        rs.getString("name"),
                        rs.getInt("active_licenses"),
                        rs.getInt("active_lane_count"),
                        rs.getObject("last_sync", OffsetDateTime.class)
                )
        );
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public CenterResponse create(@Valid @RequestBody CreateCenterRequest req,
                                 @AuthenticationPrincipal PetcUserPrincipal principal) {
        BillingContact contact = req.billingContact() == null
                ? new BillingContact(null, null, null)
                : req.billingContact();
        String id;
        try {
            id = jdbc.queryForObject("""
                    INSERT INTO tenants (slug, name, billing_contact_name, billing_email, billing_phone)
                    VALUES (?, ?, ?, ?, ?) RETURNING id::text
                    """, String.class, req.slug(), req.name(), contact.name(), contact.email(), contact.phone());
        } catch (DuplicateKeyException e) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "A center with slug '" + req.slug() + "' already exists");
        }
        jdbc.update("INSERT INTO lanes (tenant_id, lane_number) VALUES (?::uuid, 1)", id);
        jdbc.update("INSERT INTO center_authorizations (tenant_id) VALUES (?::uuid)", id);
        if (req.ltms() != null) ltms.configure(id, req.ltms(), principal);
        return new CenterResponse(id, req.slug(), req.name(), 0, 1, null);
    }

    @GetMapping("/{tenantId}/billing-contact")
    public BillingContact billingContact(@PathVariable UUID tenantId) {
        return jdbc.query("""
                SELECT billing_contact_name, billing_email, billing_phone FROM tenants WHERE id = ?
                """, (rs, row) -> new BillingContact(rs.getString(1), rs.getString(2), rs.getString(3)), tenantId)
                .stream().findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No such center"));
    }

    @PutMapping("/{tenantId}/billing-contact")
    @Transactional
    public BillingContact updateBillingContact(@PathVariable UUID tenantId, @Valid @RequestBody BillingContact contact,
                                               @AuthenticationPrincipal PetcUserPrincipal principal) {
        if (jdbc.update("""
                UPDATE tenants SET billing_contact_name = ?, billing_email = ?, billing_phone = ? WHERE id = ?
                """, contact.name(), contact.email(), contact.phone(), tenantId) == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No such center");
        }
        audit.recordSuperAdmin(principal.userId(), principal.email(), tenantId.toString(),
                "BILLING_CONTACT_UPDATED", "tenant", tenantId.toString(), Map.of("emailConfigured", contact.email() != null));
        return contact;
    }

    // ---------------------------------------------------------------- schema

    /** lastSync is null until the center has submitted at least once. */
    public record CenterResponse(
            String id,
            String slug,
            String name,
            int activeLicenses,
            int activeLaneCount,
            OffsetDateTime lastSync
    ) {}

    public record CreateCenterRequest(
            @NotBlank @Size(min = 2) String name,
            @NotBlank @Size(min = 2)
            @Pattern(regexp = "^[a-z0-9-]+$", message = "Lowercase letters, numbers, hyphens only")
            String slug,
            @Valid BillingContact billingContact,
            @Valid LtmsOnboardingService.Setup ltms
    ) {}

    public record BillingContact(@Size(max = 120) String name, @Email @Size(max = 254) String email,
                                 @Pattern(regexp = "^[+0-9(). xX-]{5,40}$") String phone) {
        public BillingContact {
            name = optional(name);
            email = optional(email);
            phone = optional(phone);
        }

        private static String optional(String value) {
            return value == null || value.isBlank() ? null : value.strip();
        }
    }
}
