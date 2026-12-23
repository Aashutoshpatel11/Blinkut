package com.blinkut.common.events;

import java.time.Instant;

public record InventoryEvent(
        String eventId,
        String eventType,       // STOCK_SEEDED, STOCK_RESERVED, STOCK_CONFIRMED, STOCK_RELEASED
        String storeId,
        String productId,
        int deltaQty,
        int availableStock,
        String reservationId,
        String correlationId,
        Instant occurredAt
) {}