package com.petc.irds.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.petc.irds.IrdsWriter;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import software.amazon.awssdk.services.secretsmanager.SecretsManagerClient;
import software.amazon.awssdk.services.secretsmanager.model.GetSecretValueRequest;
import software.amazon.awssdk.services.secretsmanager.model.GetSecretValueResponse;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class IrdsConnectionConfigurationTest {
    private final SecretsManagerClient secrets = mock(SecretsManagerClient.class);
    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withUserConfiguration(IrdsConnectionConfiguration.class)
            .withBean("ltmsSecretsManagerClient", SecretsManagerClient.class, () -> secrets)
            .withBean(ObjectMapper.class, ObjectMapper::new);

    @Test
    void disabledByDefaultDoesNotReadSecretsOrCreateWriter() {
        runner.run(context -> {
            assertThat(context).doesNotHaveBean(IrdsWriter.class);
            verify(secrets, never()).getSecretValue(any(GetSecretValueRequest.class));
        });
    }

    @Test
    void enabledWithoutConnectionConfigurationFailsClosed() {
        runner.withPropertyValues("IRDS_ENABLED=true").run(context -> {
            assertThat(context).hasFailed();
            verify(secrets, never()).getSecretValue(any(GetSecretValueRequest.class));
        });
    }

    @Test
    void enabledWithValidSecretCreatesWriterWithoutConnecting() {
        when(secrets.getSecretValue(any(GetSecretValueRequest.class))).thenReturn(
                GetSecretValueResponse.builder().secretString("{\"username\":\"operator\",\"password\":\"example\"}").build());
        runner.withPropertyValues("IRDS_ENABLED=true", "IRDS_HOST=irds.example", "IRDS_SECRET_ID=petc-prod/irds/test")
                .run(context -> assertThat(context).hasSingleBean(IrdsWriter.class));
        verify(secrets).getSecretValue(any(GetSecretValueRequest.class));
    }

    @Test
    void malformedSecretFailsWithoutExposingContents() {
        when(secrets.getSecretValue(any(GetSecretValueRequest.class))).thenReturn(
                GetSecretValueResponse.builder().secretString("sensitive-value").build());
        runner.withPropertyValues("IRDS_ENABLED=true", "IRDS_HOST=irds.example", "IRDS_SECRET_ID=petc-prod/irds/test")
                .run(context -> {
                    assertThat(context).hasFailed();
                    var trace = new java.io.StringWriter();
                    context.getStartupFailure().printStackTrace(new java.io.PrintWriter(trace));
                    assertThat(trace.toString()).doesNotContain("sensitive-value");
                });
    }
}
