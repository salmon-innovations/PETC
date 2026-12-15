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
}
