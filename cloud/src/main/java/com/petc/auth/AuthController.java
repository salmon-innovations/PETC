package com.petc.auth;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import com.petc.ingest.CenterKeyValidator;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;
    private final CenterKeyValidator centerKeyValidator;

    public AuthController(AuthService authService, CenterKeyValidator centerKeyValidator) {
        this.authService = authService;
        this.centerKeyValidator = centerKeyValidator;
    }

    /**
     * Two login shapes share this endpoint:
     * <ul>
     *   <li>with tenantSlug — a center user, scoped to that tenant;</li>
     *   <li>without — the cross-tenant operator portal, authenticated
     *       against super_admin_users.</li>
     * </ul>
     * The slug is what disambiguates them: {@code users} is unique on
     * (tenant_id, email), so an email alone cannot identify a center user.
     */
    @PostMapping("/login")
    public ResponseEntity<TokenResponse> login(@Valid @RequestBody LoginRequest req) {
        if (req.tenantSlug() == null || req.tenantSlug().isBlank()) {
            return ResponseEntity.ok(authService.loginSuperAdmin(req.email(), req.password()));
        }
        return ResponseEntity.ok(authService.login(req.email(), req.password(), req.tenantSlug()));
    }

    /** Authenticates a cloud-created center user on its commissioned desktop. */
    @PostMapping("/desktop-login")
    public ResponseEntity<TokenResponse> desktopLogin(
            @RequestHeader("X-Center-Key") String centerKey,
            @Valid @RequestBody DesktopLoginRequest req
    ) {
        var center = centerKeyValidator.validateContext(centerKey);
        return ResponseEntity.ok(authService.loginForDesktop(req.email(), req.password(), center.tenantId()));
    }

    @PostMapping("/refresh")
    public ResponseEntity<TokenResponse> refresh(@Valid @RequestBody RefreshRequest req) {
        return ResponseEntity.ok(authService.refresh(req.refreshToken()));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(@Valid @RequestBody RefreshRequest req) {
        authService.revoke(req.refreshToken());
        return ResponseEntity.noContent().build();
    }

    /** Cloud-backed self-service profile edit used by a commissioned desktop. */
    @PutMapping("/me")
    public ResponseEntity<AuthService.ProfileUpdateResponse> updateOwnProfile(
            @AuthenticationPrincipal JwtAuthFilter.PetcUserPrincipal principal,
            @Valid @RequestBody ProfileUpdateRequest req
    ) {
        requireCenterPrincipal(principal);
        return ResponseEntity.ok(authService.updateOwnProfile(
                principal.userId(), principal.tenantId(), req.email(), req.fullName()));
    }

    /** Password hashes stay in the cloud; desktop SQLite is never involved. */
    @PostMapping("/me/change-password")
    public ResponseEntity<Void> changeOwnPassword(
            @AuthenticationPrincipal JwtAuthFilter.PetcUserPrincipal principal,
            @Valid @RequestBody ChangePasswordRequest req
    ) {
        requireCenterPrincipal(principal);
        authService.changeOwnPassword(
                principal.userId(), principal.tenantId(), req.currentPassword(), req.newPassword());
        return ResponseEntity.noContent().build();
    }

    private static void requireCenterPrincipal(JwtAuthFilter.PetcUserPrincipal principal) {
        if (principal == null || principal.tenantId() == null || principal.tenantId().isBlank()) {
            throw new AuthException("A center user session is required");
        }
    }

    // ---------------------------------------------------------------- schema
    record LoginRequest(
            @NotBlank @Email String email,
            @NotBlank String password,
            // Optional: absent means a super-admin (operator portal) login.
            String tenantSlug
    ) {}

    record RefreshRequest(@NotBlank String refreshToken) {}

    record DesktopLoginRequest(@NotBlank @Email String email, @NotBlank String password) {}

    record ProfileUpdateRequest(
            @NotBlank @Email String email,
            @NotBlank @jakarta.validation.constraints.Size(min = 2, max = 120) String fullName
    ) {}

    record ChangePasswordRequest(
            @NotBlank String currentPassword,
            @NotBlank @jakarta.validation.constraints.Size(min = 12, max = 128) String newPassword
    ) {}

    /** tenantId is null for super admins, who are not tenant-scoped. */
    record TokenResponse(String accessToken, String refreshToken, UserSummary user) {}

    record UserSummary(String id, String email, String fullName, String role, String tenantId) {}

}
