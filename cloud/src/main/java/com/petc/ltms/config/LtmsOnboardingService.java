package com.petc.ltms.config;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.petc.auth.JwtAuthFilter.PetcUserPrincipal;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.services.secretsmanager.SecretsManagerClient;
import software.amazon.awssdk.services.secretsmanager.model.ResourceExistsException;

import java.time.Duration;

@Service
public class LtmsOnboardingService {
    private final LtmsCenterConfigService service;
    private final LtmsCenterConfigRepository repository;
    private final JdbcTemplate jdbc;
    private final SecretsManagerClient secrets;
    private final ObjectMapper mapper;
    private final String secretPrefix;

    public LtmsOnboardingService(LtmsCenterConfigService service, LtmsCenterConfigRepository repository,
                                 JdbcTemplate jdbc, SecretsManagerClient secrets, ObjectMapper mapper,
                                 @Value("${petc.ltms.onboarding-secret-prefix:}") String secretPrefix) {
        this.service = service;
        this.repository = repository;
        this.jdbc = jdbc;
        this.secrets = secrets;
        this.mapper = mapper;
        this.secretPrefix = secretPrefix;
    }

    @Transactional
    public LtmsCenterConfigRepository.LtmsCenterConfig configure(String tenantId, Setup setup,
                                                               PetcUserPrincipal actor) {
        var slugs = jdbc.query("SELECT slug FROM tenants WHERE id = ?::uuid FOR UPDATE",
                (rs, row) -> rs.getString(1), tenantId);
        if (slugs.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No such center");
        if (repository.findByTenantId(tenantId).isPresent()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "LTMS is already configured for this center");
        }
        if (secretPrefix.isBlank()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "LTMS password storage is unavailable in this environment");
        }
        // Use the unique, immutable slug so a transaction retry can reuse its
        // private secret if the database commit failed after the AWS write.
        String secretName = secretPrefix + "/onboarding/" + slugs.getFirst() + "/password";
        String secretRef = savePassword(secretName, setup.password());
        return service.provision(tenantId, new LtmsCenterConfigRepository.Provisioning(
                setup.username().strip(), setup.businessId().strip(), setup.petcCode().strip(),
                secretRef, LtmsCenterConfigRepository.LtmsEnvironment.PRODUCTION, false),
                new LtmsCenterConfigService.AdminActor(actor.userId(), actor.email()));
    }

    private String savePassword(String name, String password) {
        String value = mapper.createObjectNode().put("password", password).toString();
        try {
            try {
                return secrets.createSecret(r -> r.name(name).secretString(value)
                        .overrideConfiguration(c -> c.apiCallTimeout(Duration.ofSeconds(10)))).arn();
            } catch (ResourceExistsException alreadyCreated) {
                return secrets.putSecretValue(r -> r.secretId(name).secretString(value)
                        .overrideConfiguration(c -> c.apiCallTimeout(Duration.ofSeconds(10)))).arn();
            }
        } catch (SdkException e) {
            // SDK request/response details can include sensitive information.
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Unable to store the LTMS password");
        }
    }

    public record Setup(@NotBlank @Size(max = 256) String username,
                        @NotBlank @Size(max = 256) String businessId,
                        @NotBlank @Size(max = 256) String petcCode,
                        @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
                        @NotBlank @Size(max = 1024) String password) {
        @Override public String toString() { return "LtmsOnboardingService.Setup[redacted]"; }
    }
}
