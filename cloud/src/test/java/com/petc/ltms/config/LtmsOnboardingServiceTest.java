package com.petc.ltms.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.petc.auth.JwtAuthFilter.PetcUserPrincipal;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import software.amazon.awssdk.services.secretsmanager.SecretsManagerClient;
import software.amazon.awssdk.services.secretsmanager.model.CreateSecretRequest;
import software.amazon.awssdk.services.secretsmanager.model.CreateSecretResponse;

import java.util.List;
import java.util.Optional;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class LtmsOnboardingServiceTest {
    @Test
    void writesPasswordToSecretStoreAndRecordsOnlyTheReferenceWithUploadsDisabled() throws Exception {
        var configService = mock(LtmsCenterConfigService.class);
        var repository = mock(LtmsCenterConfigRepository.class);
        var jdbc = mock(JdbcTemplate.class);
        var secrets = mock(SecretsManagerClient.class);
        var mapper = new ObjectMapper();
        String tenantId = "123e4567-e89b-12d3-a456-426614174000";
        String reference = "arn:aws:secretsmanager:ap-southeast-1:123456789012:secret:example";

        when(jdbc.query(startsWith("SELECT slug"), org.mockito.ArgumentMatchers.<RowMapper<String>>any(), eq(tenantId)))
                .thenReturn(List.of("center-uat"));
        when(repository.findByTenantId(tenantId)).thenReturn(Optional.empty());
        when(secrets.createSecret(org.mockito.ArgumentMatchers.<Consumer<CreateSecretRequest.Builder>>any())).thenAnswer(call -> {
            var builder = CreateSecretRequest.builder();
            call.<Consumer<CreateSecretRequest.Builder>>getArgument(0).accept(builder);
            var request = builder.build();
            assertThat(request.name()).isEqualTo("petc-uat/ltms-centers/onboarding/center-uat/password");
            assertThat(mapper.readTree(request.secretString()).path("password").asText()).isEqualTo("synthetic-password");
            return CreateSecretResponse.builder().arn(reference).build();
        });
        var service = new LtmsOnboardingService(configService, repository, jdbc, secrets, mapper, "petc-uat/ltms-centers");
        var request = new LtmsOnboardingService.Setup("synthetic-user", "business-id", "00001", "synthetic-password");
        service.configure(tenantId, request, new PetcUserPrincipal("actor-id", null, "admin@example.test", "super_admin"));

        verify(configService).provision(tenantId, new LtmsCenterConfigRepository.Provisioning(
                "synthetic-user", "business-id", "00001", reference, LtmsCenterConfigRepository.LtmsEnvironment.PRODUCTION, false),
                new LtmsCenterConfigService.AdminActor("actor-id", "admin@example.test"));
        assertThat(mapper.writeValueAsString(request)).doesNotContain("synthetic-password", "\"password\"");
        assertThat(request.toString()).doesNotContain("synthetic-password");
    }
}
