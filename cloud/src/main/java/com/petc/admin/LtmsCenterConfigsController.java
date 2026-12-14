package com.petc.admin;

import com.petc.auth.JwtAuthFilter;
import com.petc.ltms.config.LtmsCenterConfigRepository;
import com.petc.ltms.config.LtmsCenterConfigService;
import com.petc.ltms.config.LtmsOnboardingService;
import com.petc.ltms.config.CenterLtmsAccreditationRepository;
import com.petc.ltms.config.CenterLtmsTechnicianRepository;
import com.petc.audit.AuditService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.OffsetDateTime;
import java.time.LocalDate;
import java.util.Map;

/**
 * Super-admin-only LTMS provisioning.  Password secret references are write
 * only: neither GET responses nor audit detail expose their identifier/value.
 */
@RestController
@RequestMapping("/api/ltms/centers")
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class LtmsCenterConfigsController {

    private final LtmsCenterConfigService service;
    private final LtmsOnboardingService onboarding;
    private final CenterLtmsAccreditationRepository accreditations;
    private final CenterLtmsTechnicianRepository technicians;
    private final AuditService audit;

    public LtmsCenterConfigsController(LtmsCenterConfigService service, LtmsOnboardingService onboarding,
                                       CenterLtmsAccreditationRepository accreditations,
                                       CenterLtmsTechnicianRepository technicians, AuditService audit) {
        this.service = service;
        this.onboarding = onboarding;
        this.accreditations = accreditations;
        this.technicians = technicians;
        this.audit = audit;
    }

    @GetMapping("/{tenantId}")
    public ResponseEntity<LtmsCenterConfigResponse> get(@PathVariable String tenantId) {
        return service.find(tenantId)
                .map(config -> ResponseEntity.ok(response(config)))
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    @GetMapping("/{tenantId}/accreditation")
    public ResponseEntity<AccreditationResponse> getAccreditation(@PathVariable String tenantId) {
        return accreditations.find(requireTenantId(tenantId)).map(value -> ResponseEntity.ok(accreditationResponse(value)))
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    @PutMapping("/{tenantId}/accreditation")
    public AccreditationResponse saveAccreditation(
            @PathVariable String tenantId, @Valid @RequestBody AccreditationRequest request,
            @AuthenticationPrincipal JwtAuthFilter.PetcUserPrincipal principal
    ) {
        tenantId = requireTenantId(tenantId);
        var actor = actor(principal);
        service.find(tenantId); // validates that the target center exists
        var saved = accreditations.save(tenantId, new CenterLtmsAccreditationRepository.Draft(
                request.petcAccrExp(), request.petcAuthExp()),
                request.revision(), actor.id()).orElseThrow(() ->
                new org.springframework.web.server.ResponseStatusException(HttpStatus.CONFLICT,
                        "Accreditation was changed by another administrator; reload and try again"));
        audit.recordSuperAdmin(actor.id(), actor.label(), tenantId, "LTMS_ACCREDITATION_UPDATED",
                "center_ltms_accreditation", tenantId, Map.of("changedFields",
                java.util.List.of("petcAccrExp", "petcAuthExp"),
                "revision", saved.revision()));
        return accreditationResponse(saved);
    }

    @GetMapping("/{tenantId}/technicians")
    public java.util.List<TechnicianResponse> listTechnicians(@PathVariable String tenantId) {
        return technicians.list(requireTenantId(tenantId), false).stream().map(LtmsCenterConfigsController::technicianResponse).toList();
    }

    @PostMapping("/{tenantId}/technicians")
    @ResponseStatus(HttpStatus.CREATED)
    public TechnicianResponse createTechnician(@PathVariable String tenantId, @Valid @RequestBody TechnicianRequest request,
                                               @AuthenticationPrincipal JwtAuthFilter.PetcUserPrincipal principal) {
        tenantId = requireTenantId(tenantId); var actor = actor(principal); service.find(tenantId);
        var saved = technicians.create(tenantId, technicianDraft(request), actor.id());
        audit.recordSuperAdmin(actor.id(), actor.label(), tenantId, "LTMS_TECHNICIAN_CREATED", "center_ltms_technician", saved.id(), Map.of("fullName", saved.fullName()));
        return technicianResponse(saved);
    }

    @PutMapping("/{tenantId}/technicians/{technicianId}")
    public TechnicianResponse updateTechnician(@PathVariable String tenantId, @PathVariable String technicianId,
                                               @Valid @RequestBody TechnicianRequest request,
                                               @AuthenticationPrincipal JwtAuthFilter.PetcUserPrincipal principal) {
        tenantId = requireTenantId(tenantId); var actor = actor(principal);
        var saved = technicians.update(tenantId, technicianId, technicianDraft(request), request.active(), actor.id())
                .orElseThrow(() -> new org.springframework.web.server.ResponseStatusException(HttpStatus.NOT_FOUND, "Technician not found"));
        audit.recordSuperAdmin(actor.id(), actor.label(), tenantId, "LTMS_TECHNICIAN_UPDATED", "center_ltms_technician", saved.id(), Map.of("fullName", saved.fullName(), "active", saved.active()));
        return technicianResponse(saved);
    }

    @PutMapping("/{tenantId}")
    public LtmsCenterConfigResponse provision(
            @PathVariable String tenantId,
            @Valid @RequestBody ProvisionLtmsCenterRequest request,
            @AuthenticationPrincipal JwtAuthFilter.PetcUserPrincipal principal
    ) {
        var result = service.provision(tenantId, new LtmsCenterConfigRepository.Provisioning(
                request.ltmsUsername(), request.ltmsBusinessId(), request.petcCode(),
                request.passwordSecretReference(), request.environment(), request.enabled()), actor(principal));
        return response(result);
    }

    @PostMapping("/{tenantId}/onboarding")
    public LtmsCenterConfigResponse onboard(@PathVariable java.util.UUID tenantId,
                                            @Valid @RequestBody LtmsOnboardingService.Setup setup,
                                            @AuthenticationPrincipal JwtAuthFilter.PetcUserPrincipal principal) {
        return response(onboarding.configure(tenantId.toString(), setup, principal));
    }

    @PostMapping("/{tenantId}/disable")
    public LtmsCenterConfigResponse disable(
            @PathVariable String tenantId,
            @AuthenticationPrincipal JwtAuthFilter.PetcUserPrincipal principal
    ) {
        return response(service.disable(tenantId, actor(principal)));
    }

    @PostMapping("/{tenantId}/secret-reference")
    @ResponseStatus(HttpStatus.OK)
    public LtmsCenterConfigResponse rotateSecretReference(
            @PathVariable String tenantId,
            @Valid @RequestBody RotateSecretReferenceRequest request,
            @AuthenticationPrincipal JwtAuthFilter.PetcUserPrincipal principal
    ) {
        return response(service.rotateSecretReference(tenantId, request.passwordSecretReference(), actor(principal)));
    }

    private static LtmsCenterConfigService.AdminActor actor(JwtAuthFilter.PetcUserPrincipal principal) {
        // Method security guarantees the super-admin role; keep an explicit
        // failure here so an accidental security configuration change cannot
        // write an unaudited/anonymous provisioning event.
        if (principal == null || principal.userId() == null || principal.userId().isBlank()) {
            throw new IllegalStateException("Authenticated super-admin principal is required");
        }
        return new LtmsCenterConfigService.AdminActor(principal.userId(), principal.email());
    }

    private static String requireTenantId(String tenantId) {
        try { return java.util.UUID.fromString(tenantId).toString(); }
        catch (IllegalArgumentException exception) {
            throw new org.springframework.web.server.ResponseStatusException(HttpStatus.BAD_REQUEST, "Malformed tenantId");
        }
    }

    private static AccreditationResponse accreditationResponse(CenterLtmsAccreditationRepository.Accreditation value) {
        return new AccreditationResponse(value.petcAccrExp(), value.petcAuthExp(), value.revision(), value.updatedAt());
    }

    private static CenterLtmsTechnicianRepository.Draft technicianDraft(TechnicianRequest request) {
        return new CenterLtmsTechnicianRepository.Draft(request.fullName().trim(), request.tesdaAccrNo().trim(), request.tesdaExpDate());
    }
    private static TechnicianResponse technicianResponse(CenterLtmsTechnicianRepository.Technician value) {
        return new TechnicianResponse(value.id(), value.fullName(), value.tesdaAccrNo(), value.tesdaExpDate(), value.active());
    }

    private static LtmsCenterConfigResponse response(LtmsCenterConfigRepository.LtmsCenterConfig config) {
        return new LtmsCenterConfigResponse(
                config.tenantId(), config.centerId(), config.ltmsUsername(), config.ltmsBusinessId(),
                config.petcCode(), config.environment(), config.enabled(),
                config.credentialVerificationState().name(), config.credentialVerifiedAt(), config.updatedAt());
    }

    public record ProvisionLtmsCenterRequest(
            @NotBlank @Size(max = 256) String ltmsUsername,
            @NotBlank @Size(max = 256) String ltmsBusinessId,
            @NotBlank @Size(max = 256) String petcCode,
            @NotBlank @Size(max = 1024)
            @Pattern(regexp = "^[A-Za-z0-9/_+=.@:-]+$", message = "Invalid secret reference")
            String passwordSecretReference,
            @NotNull LtmsCenterConfigRepository.LtmsEnvironment environment,
            boolean enabled
    ) {}

    public record RotateSecretReferenceRequest(
            @NotBlank @Size(max = 1024)
            @Pattern(regexp = "^[A-Za-z0-9/_+=.@:-]+$", message = "Invalid secret reference")
            String passwordSecretReference
    ) {}

    public record AccreditationRequest(
            @NotNull LocalDate petcAccrExp,
            @NotNull LocalDate petcAuthExp, @jakarta.validation.constraints.Min(0) int revision
    ) {}

    public record AccreditationResponse(LocalDate petcAccrExp, LocalDate petcAuthExp,
                                        int revision, OffsetDateTime updatedAt) {}
    public record TechnicianRequest(@NotBlank @Size(max = 256) String fullName,
                                    @NotBlank @Size(max = 256) String tesdaAccrNo,
                                    @NotNull LocalDate tesdaExpDate, boolean active) {}
    public record TechnicianResponse(String id, String fullName, String tesdaAccrNo, LocalDate tesdaExpDate, boolean active) {}

    /** Secret references and all password/JWT material are intentionally omitted. */
    public record LtmsCenterConfigResponse(
            String tenantId,
            String centerId,
            String ltmsUsername,
            String ltmsBusinessId,
            String petcCode,
            LtmsCenterConfigRepository.LtmsEnvironment environment,
            boolean enabled,
            String credentialVerificationState,
            OffsetDateTime credentialVerifiedAt,
            OffsetDateTime updatedAt
    ) {}
}
