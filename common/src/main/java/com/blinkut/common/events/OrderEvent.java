package com.blinkut.common.events;

import java.time.Instant;

public record OrderEvent(
        String eventId,
        String eventType,       // ORDER_CREATED, ORDER_CONFIRMED, ORDER_CANCELLED
        String orderId,
        String reservationId,
        String userId,
        String storeId,
        String productId,
        int qty,
        String status,
        String reason,
        String correlationId,
        Instant occurredAt
) {}