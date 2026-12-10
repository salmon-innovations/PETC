package com.petc.billing;

import org.springframework.boot.task.ThreadPoolTaskSchedulerBuilder;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

@Configuration(proxyBeanMethods = false)
class InvoiceDeliveryScheduling {
    @Bean
    ThreadPoolTaskScheduler taskScheduler(ThreadPoolTaskSchedulerBuilder builder) {
        // Keep the application's normal scheduler available for submission workers.
        return builder.build();
    }

    @Bean
    ThreadPoolTaskScheduler invoiceEmailScheduler() {
        var scheduler = new ThreadPoolTaskScheduler();
        scheduler.setThreadNamePrefix("invoice-email-");
        return scheduler;
    }
}
