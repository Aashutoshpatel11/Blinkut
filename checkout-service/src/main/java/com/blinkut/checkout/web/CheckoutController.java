package com.blinkut.checkout.web;

import com.blinkut.checkout.service.CheckoutService;
import com.blinkut.common.security.HmacSignatureUtil;
import com.blinkut.common.security.JwtUtil;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.Map;
import java.util.UUID;

@RestController
public class CheckoutController {

    private final CheckoutService checkoutService;
    private final JwtUtil jwtUtil;
    private final ObjectMapper objectMapper;
    private final String webhookSecret;

    public CheckoutController(CheckoutService checkoutService,
                              JwtUtil jwtUtil,
                              ObjectMapper objectMapper,
                              @Value("${blinkut.payment.webhook-secret}") String webhookSecret) {
        this.checkoutService = checkoutService;
        this.jwtUtil = jwtUtil;
        this.objectMapper = objectMapper;
        this.webhookSecret = webhookSecret;
    }

    @PostMapping("/api/checkout")
    public Map<String, Object> checkout(
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authHeader,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @RequestBody CheckoutRequest req) {
        String userId = extractUser(authHeader);
        var order = checkoutService.startCheckout(UUID.fromString(req.reservation_id()), userId, idempotencyKey);
        return Map.of(
                "id", order.id().toString(),
                "status", order.status(),
                "reservation_id", order.reservationId().toString()
        );
    }

    @GetMapping("/api/orders/{id}")
    public Map<String, Object> getOrder(@PathVariable UUID id) {
        var order = checkoutService.getOrder(id);
        return Map.of(
                "id", order.id().toString(),
                "status", order.status(),
                "reservation_id", order.reservationId().toString(),
                "store_id", order.storeId(),
                "product_id", order.productId(),
                "qty", order.qty()
        );
    }

    @PostMapping("/api/payments/webhook")
    public Map<String, String> paymentWebhook(
            @RequestHeader(value = "X-Signature", required = false) String signature,
            @RequestBody String rawBody) {
        if (!HmacSignatureUtil.verify(webhookSecret, rawBody, signature, 300)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid webhook signature");
        }

        JsonNode json = objectMapper.readTree(rawBody);
        String eventId = json.hasNonNull("event_id") ? json.get("event_id").asText() : null;
        UUID orderId = UUID.fromString(json.get("order_id").asText());
        String status = json.get("status").asText();

        checkoutService.handlePaymentWebhook(eventId, orderId, status);
        return Map.of("received", "true");
    }

    private String extractUser(String authHeader) {
        if (authHeader == null || !authHeader.startsWith("Bearer ")) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Missing Bearer token");
        }
        try {
            return jwtUtil.extractUserId(authHeader.substring(7));
        } catch (Exception e) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid token");
        }
    }

    public record CheckoutRequest(String reservation_id) {}
}