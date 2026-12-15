package com.petc.auth;

import com.petc.auth.AuthController.TokenResponse;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.UUID;

@Service
public class AuthService {

    /** Role claim carried by cross-tenant operator-portal tokens. */
    public static final String SUPER_ADMIN_ROLE = "super_admin";

    private final UserRepository userRepo;
    private final SuperAdminUserRepository superAdminRepo;
    private final RefreshTokenRepository tokenRepo;
    private final JwtService jwtService;
    private final PasswordEncoder passwordEncoder;
    private final CenterAccessService centerAccess;

    public AuthService(
            UserRepository userRepo,
            SuperAdminUserRepository superAdminRepo,
            RefreshTokenRepository tokenRepo,
            JwtService jwtService,
            PasswordEncoder passwordEncoder,
            CenterAccessService centerAccess
    ) {
        this.userRepo = userRepo;
        this.superAdminRepo = superAdminRepo;
        this.tokenRepo = tokenRepo;
        this.jwtService = jwtService;
        this.passwordEncoder = passwordEncoder;
        this.centerAccess = centerAccess;
    }

    /**
     * Operator-portal login.  Super admins are not tenant-scoped, so the
     * portal sends no tenantSlug and the resulting token carries a null
     * tenantId.
     */
    @Transactional
    public TokenResponse loginSuperAdmin(String email, String password) {
        var admin = superAdminRepo.findByEmail(email)
                .orElseThrow(() -> new AuthException("Invalid credentials"));

        if (!passwordEncoder.matches(password, admin.getPasswordHash())) {
            throw new AuthException("Invalid credentials");
        }

        String access = jwtService.generateAccessToken(
                admin.getId().toString(), null, admin.getEmail(), SUPER_ADMIN_ROLE);
        String refresh = jwtService.generateRefreshToken(admin.getId().toString(), null);

        tokenRepo.saveSuperAdminRefreshToken(admin.getId(), refresh);
        return new TokenResponse(access, refresh, superAdminSummary(admin));
    }

    @Transactional
    public TokenResponse login(String email, String password, String tenantSlug) {
        var user = userRepo.findByEmailAndTenantSlug(email.trim().toLowerCase(), tenantSlug)
                .orElseThrow(() -> new AuthException("Invalid credentials"));

        if (!passwordEncoder.matches(password, user.getPasswordHash())) {
            throw new AuthException("Invalid credentials");
        }
        if (!user.isActive()) {
            throw new AuthException("Account disabled");
        }
        centerAccess.requireEligible(user.getTenantId());
        user.recordLogin(OffsetDateTime.now());

        String primaryRole = user.getPrimaryRole();
        String access = jwtService.generateAccessToken(
                user.getId().toString(), user.getTenantId().toString(),
                user.getEmail(), primaryRole);
        String refresh = jwtService.generateRefreshToken(
                user.getId().toString(), user.getTenantId().toString());

        tokenRepo.saveRefreshToken(user.getId(), user.getTenantId(), refresh);
        return new TokenResponse(access, refresh, userSummary(user, primaryRole));
    }

    /** Authenticates a user using the tenant trusted by the issued desktop key. */
    @Transactional
    public TokenResponse loginForDesktop(String email, String password, String tenantId) {
        var user = userRepo.findByEmailAndTenant_Id(email.trim().toLowerCase(), java.util.UUID.fromString(tenantId))
                .orElseThrow(() -> new AuthException("Invalid credentials"));
        if (!passwordEncoder.matches(password, user.getPasswordHash())) {
            throw new AuthException("Invalid credentials");
        }
        if (!user.isActive()) {
            throw new AuthException("Account disabled");
        }
        centerAccess.requireEligible(user.getTenantId());
        user.recordLogin(OffsetDateTime.now());

        String primaryRole = user.getPrimaryRole();
        String access = jwtService.generateAccessToken(
                user.getId().toString(), user.getTenantId().toString(), user.getEmail(), primaryRole);
        String refresh = jwtService.generateRefreshToken(user.getId().toString(), user.getTenantId().toString());
        tokenRepo.saveRefreshToken(user.getId(), user.getTenantId(), refresh);
        return new TokenResponse(access, refresh, userSummary(user, primaryRole));
    }

    @Transactional
    public TokenResponse refresh(String rawRefreshToken) {
        var stored = tokenRepo.findByRawToken(rawRefreshToken)
                .orElseThrow(() -> new AuthException("Invalid refresh token"));

        if (stored.isRevoked() || stored.isExpired()) {
            throw new AuthException("Refresh token expired or revoked");
        }

        if (stored.isSuperAdmin()) {
            var admin = superAdminRepo.findById(stored.getSuperAdminId())
                    .orElseThrow(() -> new AuthException("User not found"));

            tokenRepo.revoke(stored.getId());

            String adminAccess = jwtService.generateAccessToken(
                    admin.getId().toString(), null, admin.getEmail(), SUPER_ADMIN_ROLE);
            String adminRefresh = jwtService.generateRefreshToken(admin.getId().toString(), null);

            tokenRepo.saveSuperAdminRefreshToken(admin.getId(), adminRefresh);
            return new TokenResponse(adminAccess, adminRefresh, superAdminSummary(admin));
        }

        var user = userRepo.findById(stored.getUserId())
                .orElseThrow(() -> new AuthException("User not found"));
        if (!user.isActive()) {
            throw new AuthException("Account disabled");
        }
        centerAccess.requireEligible(user.getTenantId());

        tokenRepo.revoke(stored.getId());

        String primaryRole = user.getPrimaryRole();
        String access = jwtService.generateAccessToken(
                user.getId().toString(), user.getTenantId().toString(),
                user.getEmail(), primaryRole);
        String newRefresh = jwtService.generateRefreshToken(
                user.getId().toString(), user.getTenantId().toString());

        tokenRepo.saveRefreshToken(user.getId(), user.getTenantId(), newRefresh);
        return new TokenResponse(access, newRefresh, userSummary(user, primaryRole));
    }

    @Transactional
    public void revoke(String rawRefreshToken) {
        tokenRepo.findByRawToken(rawRefreshToken)
                .ifPresent(t -> tokenRepo.revoke(t.getId()));
    }

    /**
     * Updates a tenant user's own cloud profile.  This is deliberately cloud
     * backed: a commissioned desktop must never create a separate SQLite user
     * or copy a cloud password hash locally.
     */
    @Transactional
    public ProfileUpdateResponse updateOwnProfile(
            String principalUserId, String principalTenantId, String email, String fullName
    ) {
        var user = authenticatedTenantUser(principalUserId, principalTenantId);
        String normalizedEmail = email.trim().toLowerCase();
        String normalizedName = fullName.trim();

        userRepo.findByEmailAndTenant_Id(normalizedEmail, user.getTenantId())
                .filter(existing -> !existing.getId().equals(user.getId()))
                .ifPresent(existing -> { throw new AuthException("That email address is already in use"); });
        user.updateProfile(normalizedEmail, normalizedName);

        String role = user.getPrimaryRole();
        String accessToken = jwtService.generateAccessToken(
                user.getId().toString(), user.getTenantId().toString(), user.getEmail(), role);
        return new ProfileUpdateResponse(accessToken, userSummary(user, role));
    }

    /** Changes the cloud password and revokes all refresh sessions for the account. */
    @Transactional
    public void changeOwnPassword(
            String principalUserId, String principalTenantId, String currentPassword, String newPassword
    ) {
        var user = authenticatedTenantUser(principalUserId, principalTenantId);
        if (!passwordEncoder.matches(currentPassword, user.getPasswordHash())) {
            throw new AuthException("Current password is incorrect");
        }
        user.changePasswordHash(passwordEncoder.encode(newPassword));
        tokenRepo.revokeAllForUser(user.getId(), user.getTenantId());
    }

    // ---------------------------------------------------------------- helpers

    private static AuthController.UserSummary userSummary(User user, String role) {
        return new AuthController.UserSummary(
                user.getId().toString(),
                user.getEmail(),
                user.getFullName(),
                role,
                user.getTenantId().toString()
        );
    }

    private User authenticatedTenantUser(String principalUserId, String principalTenantId) {
        if (principalUserId == null || principalTenantId == null) {
            throw new AuthException("A center user session is required");
        }
        UUID userId;
        UUID tenantId;
        try {
            userId = UUID.fromString(principalUserId);
            tenantId = UUID.fromString(principalTenantId);
        } catch (IllegalArgumentException exception) {
            throw new AuthException("Invalid user session");
        }
        var user = userRepo.findById(userId)
                .orElseThrow(() -> new AuthException("User not found"));
        if (!user.getTenantId().equals(tenantId) || !user.isActive()) {
            throw new AuthException("Account disabled");
        }
        centerAccess.requireEligible(user.getTenantId());
        return user;
    }

    public record ProfileUpdateResponse(String accessToken, AuthController.UserSummary user) {}

    /** Super admins have no tenant and no stored display name. */
    private static AuthController.UserSummary superAdminSummary(SuperAdminUser admin) {
        return new AuthController.UserSummary(
                admin.getId().toString(),
                admin.getEmail(),
                "Super Admin",
                SUPER_ADMIN_ROLE,
                null
        );
    }
}
