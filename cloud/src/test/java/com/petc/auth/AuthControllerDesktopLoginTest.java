package com.petc.auth;

import com.petc.ingest.CenterKeyValidator;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AuthControllerDesktopLoginTest {

    @Test
    void desktopLoginUsesTenantFromIssuedCenterKey() {
        AuthService authService = mock(AuthService.class);
        CenterKeyValidator centerKeyValidator = mock(CenterKeyValidator.class);
        AuthController controller = new AuthController(authService, centerKeyValidator);
        var center = new CenterKeyValidator.CenterContext("0d28c9a2-74a4-4a80-b383-4dc68f08c632", "marilao", "ACTIVE", null);
        var response = new AuthController.TokenResponse("access", "refresh",
                new AuthController.UserSummary("user-1", "operator@example.com", "Operator", "operator", center.tenantId()));
        when(centerKeyValidator.validateContext("issued-center-key")).thenReturn(center);
        when(authService.loginForDesktop("operator@example.com", "correct-password", center.tenantId())).thenReturn(response);

        var actual = controller.desktopLogin("issued-center-key",
                new AuthController.DesktopLoginRequest("operator@example.com", "correct-password"));

        assertThat(actual.getBody()).isEqualTo(response);
        verify(authService).loginForDesktop("operator@example.com", "correct-password", center.tenantId());
    }

    @Test
    void profileUpdateUsesTheSignedInTenantUser() {
        AuthService authService = mock(AuthService.class);
        CenterKeyValidator centerKeyValidator = mock(CenterKeyValidator.class);
        AuthController controller = new AuthController(authService, centerKeyValidator);
        var principal = new JwtAuthFilter.PetcUserPrincipal(
                "11111111-1111-1111-1111-111111111111",
                "22222222-2222-2222-2222-222222222222",
                "before@example.com", "operator");
        var user = new AuthController.UserSummary(
                principal.userId(), "after@example.com", "Updated Operator", "operator", principal.tenantId());
        var result = new AuthService.ProfileUpdateResponse("updated-access", user);
        when(authService.updateOwnProfile(principal.userId(), principal.tenantId(), "after@example.com", "Updated Operator"))
                .thenReturn(result);

        var response = controller.updateOwnProfile(principal,
                new AuthController.ProfileUpdateRequest("after@example.com", "Updated Operator"));

        assertThat(response.getBody()).isEqualTo(result);
        verify(authService).updateOwnProfile(
                principal.userId(), principal.tenantId(), "after@example.com", "Updated Operator");
    }

    @Test
    void passwordChangeUsesTheSignedInTenantUser() {
        AuthService authService = mock(AuthService.class);
        CenterKeyValidator centerKeyValidator = mock(CenterKeyValidator.class);
        AuthController controller = new AuthController(authService, centerKeyValidator);
        var principal = new JwtAuthFilter.PetcUserPrincipal(
                "11111111-1111-1111-1111-111111111111",
                "22222222-2222-2222-2222-222222222222",
                "operator@example.com", "operator");

        var response = controller.changeOwnPassword(principal,
                new AuthController.ChangePasswordRequest("current-password", "new-password-12"));

        assertThat(response.getStatusCode().is2xxSuccessful()).isTrue();
        verify(authService).changeOwnPassword(
                principal.userId(), principal.tenantId(), "current-password", "new-password-12");
    }
}
