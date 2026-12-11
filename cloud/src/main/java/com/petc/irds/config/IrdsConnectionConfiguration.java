package com.petc.irds.config;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.petc.irds.IrdsWriter;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import software.amazon.awssdk.services.secretsmanager.SecretsManagerClient;
import software.amazon.awssdk.services.secretsmanager.model.GetSecretValueRequest;

/** Isolated, opt-in IRDS connection; never replaces the application database. */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = "IRDS_ENABLED", havingValue = "true")
public class IrdsConnectionConfiguration {
    @Bean
    IrdsWriter irdsWriter(
            @Value("${IRDS_HOST:}") String host,
            @Value("${IRDS_PORT:3306}") int port,
            @Value("${IRDS_DATABASE:lto_petcdb}") String database,
            @Value("${IRDS_SECRET_ID:}") String secretId,
            @Qualifier("ltmsSecretsManagerClient") SecretsManagerClient secrets,
            ObjectMapper mapper) {
        if (host.isBlank() || !host.matches("[A-Za-z0-9.-]+") || secretId.isBlank()
                || port < 1 || port > 65535 || !"lto_petcdb".equals(database)) {
            throw new IllegalStateException("Invalid or incomplete IRDS connection configuration");
        }

        String username;
        String password;
        try {
            String value = secrets.getSecretValue(GetSecretValueRequest.builder().secretId(secretId).build()).secretString();
            JsonNode json = mapper.readTree(value);
            if (json == null || !json.path("username").isTextual() || !json.path("password").isTextual()) {
                throw new IllegalArgumentException();
            }
            username = json.path("username").textValue();
            password = json.path("password").textValue();
            if (username.isBlank() || password.isBlank()) throw new IllegalArgumentException();
        } catch (Exception ex) {
            // Do not propagate SDK or parser messages that could include secret contents.
            throw new IllegalStateException("Unable to load valid IRDS credentials");
        }

        DriverManagerDataSource source = new DriverManagerDataSource();
        source.setDriverClassName("com.mysql.cj.jdbc.Driver");
        source.setUrl("jdbc:mysql://" + host + ":" + port + "/" + database
                + "?sslMode=DISABLED&connectTimeout=5000&socketTimeout=10000");
        source.setUsername(username);
        source.setPassword(password);
        return new IrdsWriter(source, true);
    }
}
