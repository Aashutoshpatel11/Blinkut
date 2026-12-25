package com.blinkut.checkout.service;

import com.blinkut.common.security.HmacSignatureUtil;
import com.blinkut.common.web.CorrelationIdFilter;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

@Component
public class MockPaymentProvider {

    private static final Logger log = LoggerFactory.getLogger(MockPaymentProvider.class);

    private final RestClient restClient = RestClient.create();
    private final ObjectMapper objectMapper;
    private final String webhookSecret;
    private final String selfWebhookUrl;
    private final boolean enabled;
    private final long delayMs;
    private final double failureRate;

    public MockPaymentProvider(ObjectMapper objectMapper,
                               @Value("${blinkut.payment.webhook-secret}") String webhookSecret,
                               @Value("${blinkut.payment.self-webhook-url}") String selfWebhookUrl,
                               @Value("${blinkut.payment.mock-enabled:true}") boolean enabled,
                               @Value("${blinkut.payment.mock-delay-ms:300}") long delayMs,
                               @Value("${blinkut.payment.mock-failure-rate:0.0}") double failureRate) {
        this.objectMapper = objectMapper;
        this.webhookSecret = webhookSecret;
        this.selfWebhookUrl = selfWebhookUrl;
        this.enabled = enabled;
        this.delayMs = delayMs;
        this.failureRate = failureRate;
    }

    public void initiateAsyncPayment(UUID orderId, String correlationId) {
        if (!enabled) return;

        Thread.startVirtualThread(() -> {
            try {
                if (delayMs > 0) Thread.sleep(delayMs);

                boolean failed = ThreadLocalRandom.current().nextDouble() < failureRate;
                String status = failed ? "FAILED" : "PAID";
                String eventId = "evt_" + UUID.randomUUID();

                String rawBody = objectMapper.writeValueAsString(Map.of(
                        "event_id", eventId,
                        "order_id", orderId.toString(),
                        "status", status
                ));

                String signature = HmacSignatureUtil.sign(webhookSecret, rawBody, Instant.now().getEpochSecond());

                restClient.post()
                        .uri(selfWebhookUrl)
                        .contentType(MediaType.APPLICATION_JSON)
                        .header("X-Signature", signature)
                        .header(CorrelationIdFilter.HEADER, correlationId != null ? correlationId : "")
                        .body(rawBody)
                        .retrieve()
                        .toBodilessEntity();
            } catch (Exception e) {
                log.warn("Mock payment webhook dispatch failed for order {}: {}", orderId, e.getMessage());
            }
        });
    }
}