package com.petc.billing;

import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import software.amazon.awssdk.core.client.config.ClientOverrideConfiguration;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.retries.StandardRetryStrategy;
import software.amazon.awssdk.services.sesv2.SesV2Client;
import software.amazon.awssdk.services.sesv2.model.MessageTag;
import software.amazon.awssdk.services.sesv2.model.SesV2Exception;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

@Component
class InvoiceDeliveryWorker {
    private static final Logger log = LoggerFactory.getLogger(InvoiceDeliveryWorker.class);
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("MMM d, uuuu", Locale.ENGLISH);
    private final InvoiceDeliveryService delivery;
    private final Mode mode;
    private final String sender;
    private final SesV2Client client;

    InvoiceDeliveryWorker(InvoiceDeliveryService delivery,
                          @Value("${petc.billing.invoice-email-mode:disabled}") String mode,
                          @Value("${petc.billing.invoice-email-sender:}") String sender,
                          @Value("${petc.s3.region:ap-southeast-1}") String region) {
        this.delivery = delivery;
        this.mode = Mode.valueOf(mode.strip().toUpperCase(Locale.ROOT));
        this.sender = sender;
        if (this.mode == Mode.SES && sender.isBlank()) throw new IllegalArgumentException("Invoice email sender is required");
        client = this.mode == Mode.SES ? SesV2Client.builder().region(Region.of(region))
                .overrideConfiguration(ClientOverrideConfiguration.builder()
                        // SES SendEmail has no idempotency token. Automatic retries could duplicate a send.
                        .retryStrategy(StandardRetryStrategy.builder().maxAttempts(1).build())
                        .apiCallTimeout(Duration.ofSeconds(15)).build()).build() : null;
    }

    @Scheduled(fixedDelayString = "${petc.billing.invoice-email-delay-ms:5000}", scheduler = "invoiceEmailScheduler")
    void dispatch() {
        if (mode == Mode.DISABLED) return;
        delivery.expireClaims();
        for (int i = 0; i < 10; i++) {
            var next = delivery.claim();
            if (next.isEmpty()) return;
            deliver(next.get());
        }
    }

    private void deliver(InvoiceDeliveryService.Email email) {
        if (mode == Mode.MOCK) {
            delivery.finish(email.id(), InvoiceDeliveryService.Outcome.SIMULATED, null);
            return;
        }
        String messageId;
        try {
            messageId = client.sendEmail(r -> r.fromEmailAddress(sender)
                    .destination(d -> d.toAddresses(email.recipient()))
                    .emailTags(MessageTag.builder().name("invoice_id").value(email.id().toString()).build())
                    .content(c -> c.simple(m -> m
                            .subject(s -> s.data("PETC statement " + email.number()).charset("UTF-8"))
                            .body(b -> b.text(t -> t.data(statement(email)).charset("UTF-8")))))).messageId();
        } catch (SesV2Exception e) {
            boolean rejected = e.statusCode() >= 400 && e.statusCode() < 500 && e.statusCode() != 408;
            delivery.finish(email.id(), rejected ? InvoiceDeliveryService.Outcome.FAILED : InvoiceDeliveryService.Outcome.UNKNOWN, null);
            log.warn("Invoice email request failed with HTTP status {} for invoice {}", e.statusCode(), email.id());
            return;
        } catch (RuntimeException e) {
            delivery.finish(email.id(), InvoiceDeliveryService.Outcome.UNKNOWN, null);
            log.warn("Invoice email result is unknown for invoice {}", email.id());
            return;
        }
        delivery.finish(email.id(), InvoiceDeliveryService.Outcome.SUBMITTED, messageId);
    }

    private static String statement(InvoiceDeliveryService.Email email) {
        ZoneId zone = ZoneId.of(email.timezone());
        return """
                PETC postpaid statement %s
                Center: %s
                Period: %s to %s
                Total: PHP %s
                Due: %s

                Open Billing in your PETC Desktop app for the statement and accepted CEC details.
                """.formatted(email.number(), email.center(),
                DATE.format(email.periodStart().atZoneSameInstant(zone)),
                DATE.format(email.periodEnd().atZoneSameInstant(zone).minusDays(1)),
                BigDecimal.valueOf(email.totalCentavos(), 2).toPlainString(),
                DATE.format(email.dueAt().atZoneSameInstant(zone)));
    }

    @PreDestroy
    void close() {
        if (client != null) client.close();
    }

    private enum Mode { DISABLED, MOCK, SES }
}
