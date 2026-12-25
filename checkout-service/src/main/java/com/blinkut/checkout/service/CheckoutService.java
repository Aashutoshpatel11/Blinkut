package com.blinkut.checkout.service;

import com.blinkut.checkout.client.InventoryClient;
import com.blinkut.common.events.OrderEvent;
import com.blinkut.common.web.CorrelationIdFilter;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.UUID;

@Service
public class CheckoutService {

    private static final Logger log = LoggerFactory.getLogger(CheckoutService.class);

    private final JdbcClient jdbc;
    private final InventoryClient inventoryClient;
    private final MockPaymentProvider mockPaymentProvider;
    private final ObjectMapper objectMapper;

    public CheckoutService(JdbcClient jdbc,
                           InventoryClient inventoryClient,
                           MockPaymentProvider mockPaymentProvider,
                           ObjectMapper objectMapper) {
        this.jdbc = jdbc;
        this.inventoryClient = inventoryClient;
        this.mockPaymentProvider = mockPaymentProvider;
        this.objectMapper = objectMapper;
    }

    public OrderView startCheckout(UUID reservationId, String userId, String idempotencyKey) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Idempotency-Key header is required");
        }

        // Fast-path idempotency check
        var existing = findByIdempotencyKey(idempotencyKey);
        if (existing != null) {
            return existing;
        }

        // Validate reservation with inventory-service
        var reservation = inventoryClient.getReservation(reservationId);
        if (!reservation.userId().equals(userId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Reservation does not belong to user");
        }
        if (!"RESERVED".equals(reservation.status())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Reservation is " + reservation.status());
        }

        OrderView created;
        try {
            created = createPendingOrder(reservation, idempotencyKey);
        } catch (DataIntegrityViolationException e) {
            // Concurrent duplicate request with same Idempotency-Key or reservationId
            OrderView raced = findByIdempotencyKey(idempotencyKey);
            if (raced != null) return raced;
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Order already exists for reservation");
        }

        mockPaymentProvider.initiateAsyncPayment(created.id(), MDC.get(CorrelationIdFilter.MDC_KEY));
        return created;
    }

    @Transactional
    protected OrderView createPendingOrder(InventoryClient.ReservationDto res, String idempotencyKey) {
        UUID orderId = UUID.randomUUID();
        jdbc.sql("""
                INSERT INTO checkout.orders
                    (id, reservation_id, user_id, store_id, product_id, qty, idempotency_key, status)
                VALUES (:id, :resId, :userId, :storeId, :productId, :qty, :idemKey, 'PENDING')
                """)
                .param("id", orderId)
                .param("resId", res.id())
                .param("userId", res.userId())
                .param("storeId", res.storeId())
                .param("productId", res.productId())
                .param("qty", res.qty())
                .param("idemKey", idempotencyKey)
                .update();

        OrderView view = new OrderView(orderId, res.id(), res.userId(), res.storeId(), res.productId(), res.qty(), "PENDING", null);
        writeOutbox("ORDER_CREATED", view);
        return view;
    }

    @Transactional
    public void handlePaymentWebhook(String eventId, UUID orderId, String paymentStatus) {
        String dedupeId = (eventId != null && !eventId.isBlank()) ? eventId : orderId + ":" + paymentStatus;

        int inserted = jdbc.sql("""
                INSERT INTO checkout.payment_webhooks (event_id, order_id, status)
                VALUES (:eventId, :orderId, :status)
                ON CONFLICT (event_id) DO NOTHING
                """)
                .param("eventId", dedupeId)
                .param("orderId", orderId)
                .param("status", paymentStatus)
                .update();

        if (inserted == 0) {
            return; // Idempotent webhook replay
        }

        OrderView order = findOrderForUpdate(orderId);
        if (!"PENDING".equals(order.status())) {
            return; // Already finalized
        }

        boolean isPaid = "PAID".equalsIgnoreCase(paymentStatus)
                || "SUCCEEDED".equalsIgnoreCase(paymentStatus)
                || "SUCCESS".equalsIgnoreCase(paymentStatus);

        if (isPaid) {
            try {
                inventoryClient.confirmReservation(order.reservationId());
                updateOrderStatus(order, "CONFIRMED", null, "ORDER_CONFIRMED");
            } catch (Exception e) {
                log.error("Failed to confirm reservation {} for order {}; compensating", order.reservationId(), orderId, e);
                compensateOrder(order, "INVENTORY_CONFIRM_FAILED");
            }
        } else {
            compensateOrder(order, "PAYMENT_" + paymentStatus.toUpperCase());
        }
    }

    @Transactional
    public void compensateOrder(OrderView order, String reason) {
        try {
            inventoryClient.releaseReservation(order.reservationId());
        } catch (Exception e) {
            log.warn("Compensation release failed for reservation {}: {}", order.reservationId(), e.getMessage());
        }
        updateOrderStatus(order, "CANCELLED", reason, "ORDER_CANCELLED");
    }

    public OrderView getOrder(UUID orderId) {
        return jdbc.sql("""
                SELECT id, reservation_id, user_id, store_id, product_id, qty, status, failure_reason
                FROM checkout.orders WHERE id = :id
                """)
                .param("id", orderId)
                .query(OrderView.class)
                .optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Order not found"));
    }

    private OrderView findByIdempotencyKey(String key) {
        return jdbc.sql("""
                SELECT id, reservation_id, user_id, store_id, product_id, qty, status, failure_reason
                FROM checkout.orders WHERE idempotency_key = :key
                """)
                .param("key", key)
                .query(OrderView.class)
                .optional()
                .orElse(null);
    }

    private OrderView findOrderForUpdate(UUID id) {
        return jdbc.sql("""
                SELECT id, reservation_id, user_id, store_id, product_id, qty, status, failure_reason
                FROM checkout.orders WHERE id = :id FOR UPDATE
                """)
                .param("id", id)
                .query(OrderView.class)
                .optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Order not found"));
    }

    private void updateOrderStatus(OrderView order, String status, String reason, String eventType) {
        jdbc.sql("""
                UPDATE checkout.orders
                SET status = :status, failure_reason = :reason, updated_at = now()
                WHERE id = :id
                """)
                .param("status", status)
                .param("reason", reason)
                .param("id", order.id())
                .update();

        OrderView updated = new OrderView(
                order.id(), order.reservationId(), order.userId(),
                order.storeId(), order.productId(), order.qty(), status, reason
        );
        writeOutbox(eventType, updated);
    }

    private void writeOutbox(String eventType, OrderView order) {
        UUID eventId = UUID.randomUUID();
        OrderEvent event = new OrderEvent(
                eventId.toString(),
                eventType,
                order.id().toString(),
                order.reservationId().toString(),
                order.userId(),
                order.storeId(),
                order.productId(),
                order.qty(),
                order.status(),
                order.failureReason(),
                MDC.get(CorrelationIdFilter.MDC_KEY),
                Instant.now()
        );
        String json = objectMapper.writeValueAsString(event);
        jdbc.sql("""
                INSERT INTO checkout.outbox_events (id, partition_key, event_type, payload)
                VALUES (:id, :key, :type, CAST(:payload AS jsonb))
                """)
                .param("id", eventId)
                .param("key", order.id().toString())
                .param("type", eventType)
                .param("payload", json)
                .update();
    }

    public record OrderView(
            UUID id, UUID reservationId, String userId, String storeId,
            String productId, int qty, String status, String failureReason
    ) {}
}