package com.petc.ltms;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.petc.ltms.config.LtmsCenterConfigRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;

/** Performs one safety-gated, center-scoped LTMS upload command. */
@Component
public class LtmsSubmissionGateway {
    private static final Logger log = LoggerFactory.getLogger(LtmsSubmissionGateway.class);
    private static final ZoneId PHILIPPINE_TIME = ZoneId.of("Asia/Manila");

    private final LtmsCenterConfigRepository configs;
    private final LtmsCredentialsResolver credentialsResolver;
    private final LtmsTokenManager tokens;
    private final LtmsCecNumberAllocator cecNumbers;
    private final CenterLtmsAccreditationResolver accreditationResolver;
    private final LtmsCecPayloadMapper payloadMapper;
    private final LtmsV2Client client;
    private final ObjectMapper mapper;

    public LtmsSubmissionGateway(
            LtmsCenterConfigRepository configs,
            LtmsCredentialsResolver credentialsResolver,
            LtmsTokenManager tokens,
            LtmsCecNumberAllocator cecNumbers,
            CenterLtmsAccreditationResolver accreditationResolver,
            LtmsV2Client client,
            ObjectMapper mapper
    ) {
        this.configs = configs;
        this.credentialsResolver = credentialsResolver;
        this.tokens = tokens;
        this.cecNumbers = cecNumbers;
        this.accreditationResolver = accreditationResolver;
        this.client = client;
        this.mapper = mapper;
        this.payloadMapper = new LtmsCecPayloadMapper(mapper);
    }

    public Result upload(
            String submissionId,
            String tenantId,
            String centerId,
            String canonicalPayloadJson
    ) {
        var config = configs.findEnabledFor(tenantId, centerId)
                .orElseThrow(LtmsCenterNotEnabledException::new);
        if (config.environment() != LtmsCenterConfigRepository.LtmsEnvironment.PRODUCTION) {
            throw new IllegalArgumentException(
                    "LTMS upload blocked: Only a production LTMS center configuration may upload CEC records");
        }

        // Never trust a workstation-provided accreditation. Validate and add
        // the center record before a CEC is consumed or LTMS is contacted.
        // Any failure here is definitively local: no CEC upload has started.
        // Convert unexpected infrastructure failures to an operator-visible
        // correction state instead of incorrectly marking them RECONCILING.
        LtmsCecNumberAllocator.Allocation allocation;
        LtmsDtos.CecUploadRequest request;
        String failureStage = "ACCREDITATION";
        String testId = null;
        try {
            JsonNode canonical = accreditationResolver.apply(tenantId, parse(canonicalPayloadJson));
            testId = text(canonical, "testId");
            failureStage = "CEC_ALLOCATION";
            allocation = cecNumbers.allocateForSubmission(
                    submissionId, tenantId, config.petcCode(), text(canonical, "orNo"));
            failureStage = "PAYLOAD_MAPPING";
            request = payloadMapper.map(canonical, allocation.cecNumber());
        } catch (LtmsCecNumberAllocator.DuplicateCecNumberException duplicateCec) {
            log.warn("ltms_preparation_failed submissionId={} testId={} stage=CEC_ALLOCATION sqlState=23505 constraint=submissions_tenant_cec_number_unique cecNumber={}",
                    submissionId, testId, duplicateCec.cecNumber());
            throw duplicateCec;
        } catch (IllegalArgumentException validation) {
            log.warn("ltms_preparation_failed submissionId={} testId={} stage={} sqlState=null constraint=null reason={}",
                    submissionId, testId, failureStage, validation.getMessage());
            throw validation;
        } catch (RuntimeException preparationFailure) {
            log.error("ltms_preparation_failed submissionId={} testId={} stage={} sqlState={} constraint={}",
                    submissionId, testId, failureStage, sqlState(preparationFailure), constraintName(preparationFailure), preparationFailure);
            throw new IllegalArgumentException(
                    "LTMS upload preparation failed before a CEC was assigned. "
                            + "Check center accreditation and technician settings.",
                    preparationFailure);
        }

        return credentialsResolver.withCredentials(config, credentials -> {
            ParsedLtmsJwt token = tokens.getOrAcquire(credentials);
            LtmsDtos.Response response = client.upload(context(config, token), request);
            if (response.outcome() == LtmsOutcome.AUTH_REFRESH_ONCE) {
                ParsedLtmsJwt refreshed = tokens.refreshOnce(credentials);
                response = client.upload(context(config, refreshed), request);
            }
            return interpret(response, allocation);
        });
    }

    private Result interpret(LtmsDtos.Response response, LtmsCecNumberAllocator.Allocation allocation) {
        JsonNode body = response.body();
        String inboxId = response.inboxId().orElse(text(body, "inbox_id"));
        if (response.isSuccess()) {
            String cecNumber = defaultIfBlank(text(body, "cec_number"), allocation.cecNumber());
            String evaluation = defaultIfBlank(text(body, "evaluation"), "PASSED").toUpperCase();
            return new Result(true, evaluation, cecNumber, allocation.orNumber(), inboxId,
                    expiry(text(body, "expiry_date")), null, null, reasons(body));
        }

        LtmsDtos.Error error = response.error().orElse(new LtmsDtos.Error(
                null, "LTMS rejected the CEC upload", java.util.List.of()));
        String message = error.message() == null || error.message().isBlank()
                ? "LTMS rejected the CEC upload" : error.message();
        return new Result(false, stateFor(response.outcome()), allocation.cecNumber(), allocation.orNumber(),
                inboxId, null, error.code(), message, reasons(body));
    }

    private JsonNode parse(String json) {
        try {
            return mapper.readTree(json);
        } catch (Exception exception) {
            throw new IllegalArgumentException("Submission payload is not valid JSON", exception);
        }
    }

    private static LtmsRequestContext context(
            LtmsCenterConfigRepository.LtmsCenterConfig config,
            ParsedLtmsJwt token
    ) {
        return new LtmsRequestContext(config.ltmsUsername(), config.ltmsBusinessId(), token.rawToken());
    }

    private static String stateFor(LtmsOutcome outcome) {
        return switch (outcome) {
            case AUTH_BLOCKED, MISSING_PRIVILEGE -> "AUTH_BLOCKED";
            case FAILED_EVALUATION -> "FAILED_EVALUATION";
            // Keep explicit LTMS rejections operator-visible. The government
            // API does not define a safe automatic replay contract.
            case DEFER, DEFER_TO_NEXT_DAY -> "ACTION_REQUIRED";
            case RECONCILE -> "RECONCILING";
            default -> "ACTION_REQUIRED";
        };
    }

    private static Instant expiry(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return Instant.parse(value);
        } catch (java.time.format.DateTimeParseException noOffset) {
            return LocalDateTime.parse(value).atZone(PHILIPPINE_TIME).toInstant();
        }
    }

    private static String reasons(JsonNode body) {
        JsonNode value = body == null ? null : body.get("reasons");
        return value == null || !value.isArray() ? "[]" : value.toString();
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node == null ? null : node.get(field);
        return value == null || value.isNull() ? null : value.asText();
    }

    private static String defaultIfBlank(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value;
    }

    private static String sqlState(Throwable error) {
        for (Throwable cause = error; cause != null; cause = cause.getCause()) {
            if (cause instanceof java.sql.SQLException sql && sql.getSQLState() != null) return sql.getSQLState();
        }
        return null;
    }

    private static String constraintName(Throwable error) {
        for (Throwable cause = error; cause != null; cause = cause.getCause()) {
            String message = cause.getMessage();
            if (message != null && message.contains("submissions_tenant_cec_number_unique")) {
                return "submissions_tenant_cec_number_unique";
            }
        }
        return null;
    }

    public record Result(
            boolean accepted,
            String evaluationOrState,
            String cecNumber,
            String orNumber,
            String inboxId,
            Instant expiry,
            Integer errorCode,
            String errorMessage,
            String reasonsJson
    ) { }
}
