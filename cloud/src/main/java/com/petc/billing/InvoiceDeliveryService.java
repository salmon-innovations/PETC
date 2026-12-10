package com.petc.billing;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.OffsetDateTime;
import java.util.Optional;
import java.util.UUID;

@Service
public class InvoiceDeliveryService {
    private final JdbcTemplate jdbc;

    public InvoiceDeliveryService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    Optional<Email> claim() {
        return jdbc.query("""
                WITH next_invoice AS (
                    SELECT d.invoice_id FROM billing_invoice_delivery d
                    JOIN billing_invoices i ON i.id = d.invoice_id AND i.status <> 'VOID'
                    WHERE d.status = 'QUEUED'
                    ORDER BY d.updated_at, d.invoice_id
                    LIMIT 1 FOR UPDATE OF d SKIP LOCKED
                )
                UPDATE billing_invoice_delivery d
                SET status = 'SENDING', attempt_count = attempt_count + 1, updated_at = now()
                FROM next_invoice n, billing_invoices i
                WHERE d.invoice_id = n.invoice_id AND i.id = d.invoice_id
                RETURNING d.invoice_id, d.recipient_email, i.invoice_number, i.center_name_snapshot,
                          i.total_centavos, i.due_at, i.period_start, i.period_end, i.billing_timezone
                """, (rs, row) -> new Email(rs.getObject(1, UUID.class), rs.getString(2),
                rs.getString(3), rs.getString(4), rs.getLong(5), rs.getObject(6, OffsetDateTime.class),
                rs.getObject(7, OffsetDateTime.class), rs.getObject(8, OffsetDateTime.class), rs.getString(9)))
                .stream().findFirst();
    }

    void finish(UUID invoiceId, Outcome outcome, String providerId) {
        jdbc.update("""
                UPDATE billing_invoice_delivery SET status = ?, provider_message_id = ?, updated_at = now()
                WHERE invoice_id = ? AND status = 'SENDING'
                """, outcome.name(), providerId, invoiceId);
    }

    void expireClaims() {
        // A crashed process may already have sent the email. Never resend an uncertain attempt.
        jdbc.update("""
                UPDATE billing_invoice_delivery SET status = 'UNKNOWN', updated_at = now()
                WHERE status = 'SENDING' AND updated_at < now() - interval '5 minutes'
                """);
    }

    public Optional<Delivery> status(UUID tenantId, UUID invoiceId) {
        return jdbc.query("""
                SELECT COALESCE(d.status, 'NOT_QUEUED'), d.recipient_email,
                       COALESCE(d.attempt_count, 0), d.updated_at
                FROM billing_invoices i LEFT JOIN billing_invoice_delivery d ON d.invoice_id = i.id
                WHERE i.tenant_id = ? AND i.id = ?
                """, (rs, row) -> new Delivery(rs.getString(1), rs.getString(2), rs.getInt(3),
                rs.getObject(4, OffsetDateTime.class)), tenantId, invoiceId).stream().findFirst();
    }

    public boolean queue(UUID tenantId, UUID invoiceId) {
        // Failed means SES definitively rejected the request. A manual retry
        // can correct the recipient, while accepted/uncertain work stays fixed.
        return jdbc.update("""
                INSERT INTO billing_invoice_delivery (invoice_id, recipient_email, status)
                SELECT i.id, t.billing_email, 'QUEUED'
                  FROM billing_invoices i JOIN tenants t ON t.id = i.tenant_id
                 WHERE i.tenant_id = ? AND i.id = ? AND i.status <> 'VOID' AND t.billing_email IS NOT NULL
                ON CONFLICT (invoice_id) DO UPDATE SET recipient_email = EXCLUDED.recipient_email,
                    status = 'QUEUED', provider_message_id = NULL, updated_at = now()
                WHERE billing_invoice_delivery.status IN ('MISSING_EMAIL', 'FAILED')
                """, tenantId, invoiceId) == 1;
    }

    enum Outcome { SUBMITTED, SIMULATED, FAILED, UNKNOWN }

    record Email(UUID id, String recipient, String number, String center, long totalCentavos, OffsetDateTime dueAt,
                 OffsetDateTime periodStart, OffsetDateTime periodEnd, String timezone) {}

    public record Delivery(String status, String recipient, int attemptCount, OffsetDateTime updatedAt) {}
}
