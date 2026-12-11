package com.petc.admin;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

/** Super-admin billing contacts, stored separately from issued lane credentials. */
@RestController
@RequestMapping("/api/tenants/{tenantId}/billing-contact")
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class BillingContactsController {
    private final JdbcTemplate jdbc;

    public BillingContactsController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping
    public BillingContact get(@PathVariable String tenantId) {
        requireTenant(tenantId);
        List<BillingContact> contacts = jdbc.query("""
                SELECT contact_name, email, phone
                  FROM center_billing_contacts
                 WHERE tenant_id = ?::uuid
                """, (rs, row) -> new BillingContact(
                rs.getString("contact_name"), rs.getString("email"), rs.getString("phone")), tenantId);
        return contacts.isEmpty() ? new BillingContact("", "", "") : contacts.getFirst();
    }

    @PutMapping
    public BillingContact save(@PathVariable String tenantId, @Valid @RequestBody BillingContact request) {
        requireTenant(tenantId);
        BillingContact normalized = new BillingContact(trim(request.name()), trim(request.email()), trim(request.phone()));
        jdbc.update("""
                INSERT INTO center_billing_contacts (tenant_id, contact_name, email, phone, updated_at)
                VALUES (?::uuid, ?, ?, ?, now())
                ON CONFLICT (tenant_id) DO UPDATE SET
                    contact_name = EXCLUDED.contact_name,
                    email = EXCLUDED.email,
                    phone = EXCLUDED.phone,
                    updated_at = now()
                """, tenantId, normalized.name(), normalized.email(), normalized.phone());
        return normalized;
    }

    private void requireTenant(String tenantId) {
        try {
            java.util.UUID.fromString(tenantId);
        } catch (IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Malformed tenantId");
        }
        Integer count = jdbc.queryForObject("SELECT count(*) FROM tenants WHERE id = ?::uuid", Integer.class, tenantId);
        if (count == null || count == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No such center");
        }
    }

    private static String trim(String value) {
        return value == null ? "" : value.trim();
    }

    public record BillingContact(
            @Size(max = 120) String name,
            @Email @Size(max = 254) String email,
            @Size(max = 40) String phone
    ) {}
}
