package com.petc.billing;

import com.petc.audit.AuditService;
import com.petc.auth.JwtAuthFilter.PetcUserPrincipal;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/admin/billing/centers/{tenantId}/invoices/{invoiceId}/delivery")
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class InvoiceDeliveryController {
    private final InvoiceDeliveryService service;
    private final AuditService audit;

    public InvoiceDeliveryController(InvoiceDeliveryService service, AuditService audit) {
        this.service = service;
        this.audit = audit;
    }

    @GetMapping
    public InvoiceDeliveryService.Delivery status(@PathVariable UUID tenantId, @PathVariable UUID invoiceId) {
        return service.status(tenantId, invoiceId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No such invoice"));
    }

    @PostMapping
    @Transactional
    public InvoiceDeliveryService.Delivery queue(@PathVariable UUID tenantId, @PathVariable UUID invoiceId,
                                                @AuthenticationPrincipal PetcUserPrincipal actor) {
        status(tenantId, invoiceId);
        if (!service.queue(tenantId, invoiceId)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Email cannot be queued. Check the billing email and delivery status.");
        }
        audit.recordSuperAdmin(actor.userId(), actor.email(), tenantId.toString(),
                "INVOICE_EMAIL_QUEUED", "invoice", invoiceId.toString(), Map.of());
        return status(tenantId, invoiceId);
    }
}
