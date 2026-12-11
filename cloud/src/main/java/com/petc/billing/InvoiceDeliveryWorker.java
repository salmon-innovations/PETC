package com.petc.billing;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import java.util.Locale;

@Component
class InvoiceDeliveryWorker {
    private final InvoiceDeliveryService delivery;
    private final Mode mode;
    InvoiceDeliveryWorker(InvoiceDeliveryService delivery,
                          @Value("${petc.billing.invoice-email-mode:disabled}") String mode) {
        this.delivery = delivery;
        this.mode = Mode.valueOf(mode.strip().toUpperCase(Locale.ROOT));
    }

    @Scheduled(fixedDelayString = "${petc.billing.invoice-email-delay-ms:5000}", scheduler = "invoiceEmailScheduler")
    void dispatch() {
        if (mode == Mode.DISABLED) return;
        delivery.expireClaims();
        for (int i = 0; i < 10; i++) {
            var next = delivery.claim();
            if (next.isEmpty()) return;
            delivery.finish(next.get(), InvoiceDeliveryService.Outcome.SIMULATED, null);
        }
    }

    private enum Mode { DISABLED, MOCK }
}
