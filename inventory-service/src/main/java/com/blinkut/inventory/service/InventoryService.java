package com.blinkut.inventory.service;

import com.blinkut.common.events.InventoryEvent;
import com.blinkut.common.web.CorrelationIdFilter;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class InventoryService {

    private final JdbcClient jdbc;
    private final ObjectMapper objectMapper;
    private final long reservationTtlSeconds;

    public InventoryService(JdbcClient jdbc,
                            ObjectMapper objectMapper,
                            @Value("${blinkut.reservation.ttl-seconds:300}") long reservationTtlSeconds) {
        this.jdbc = jdbc;
        this.objectMapper = objectMapper;
        this.reservationTtlSeconds = reservationTtlSeconds;
    }

    @Transactional
    public void seedStock(String storeId, String productId, int stock) {
        jdbc.sql("""
                INSERT INTO inventory.stock (store_id, product_id, available, reserved, updated_at)
                VALUES (:storeId, :productId, :stock, 0, now())
                ON CONFLICT (store_id, product_id)
                DO UPDATE SET available = :stock, reserved = 0, updated_at = now()
                """)
                .param("storeId", storeId)
                .param("productId", productId)
                .param("stock", stock)
                .update();

        writeOutbox("STOCK_SEEDED", storeId, productId, stock, stock, null);
    }

    @Transactional
    public UUID reserve(String storeId, String productId, String userId, int qty) {
        if (qty <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "qty must be positive");
        }

        // Atomic conditional UPDATE: Postgres row lock guarantees zero oversell under concurrency
        Integer remaining = jdbc.sql("""
                UPDATE inventory.stock
                SET available = available - :qty,
                    reserved = reserved + :qty,
                    updated_at = now()
                WHERE store_id = :storeId
                  AND product_id = :productId
                  AND available >= :qty
                RETURNING available
                """)
                .param("qty", qty)
                .param("storeId", storeId)
                .param("productId", productId)
                .query(Integer.class)
                .optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT, "Sold out"));

        UUID reservationId = UUID.randomUUID();
        Instant expiresAt = Instant.now().plusSeconds(reservationTtlSeconds);

        jdbc.sql("""
                INSERT INTO inventory.reservations (id, store_id, product_id, user_id, qty, status, expires_at)
                VALUES (:id, :storeId, :productId, :userId, :qty, 'RESERVED', :expiresAt)
                """)
                .param("id", reservationId)
                .param("storeId", storeId)
                .param("productId", productId)
                .param("userId", userId)
                .param("qty", qty)
                .param("expiresAt", Timestamp.from(expiresAt))
                .update();

        writeOutbox("STOCK_RESERVED", storeId, productId, -qty, remaining, reservationId.toString());
        return reservationId;
    }

    @Transactional
    public void confirm(UUID reservationId) {
        var res = findReservationForUpdate(reservationId);
        if ("CONFIRMED".equals(res.status())) {
            return; // Idempotent
        }
        if (!"RESERVED".equals(res.status())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Reservation is " + res.status());
        }

        jdbc.sql("UPDATE inventory.reservations SET status = 'CONFIRMED', updated_at = now() WHERE id = :id")
                .param("id", reservationId)
                .update();

        Integer remaining = jdbc.sql("""
                UPDATE inventory.stock
                SET reserved = reserved - :qty, updated_at = now()
                WHERE store_id = :storeId AND product_id = :productId
                RETURNING available
                """)
                .param("qty", res.qty())
                .param("storeId", res.storeId())
                .param("productId", res.productId())
                .query(Integer.class)
                .single();

        writeOutbox("STOCK_CONFIRMED", res.storeId(), res.productId(), 0, remaining, reservationId.toString());
    }

    @Transactional
    public void release(UUID reservationId, String targetStatus) {
        var res = findReservationForUpdate(reservationId);
        if ("RELEASED".equals(res.status()) || "EXPIRED".equals(res.status())) {
            return; // Idempotent
        }
        if (!"RESERVED".equals(res.status())) {
            return;
        }

        jdbc.sql("UPDATE inventory.reservations SET status = :status, updated_at = now() WHERE id = :id")
                .param("status", targetStatus)
                .param("id", reservationId)
                .update();

        Integer remaining = jdbc.sql("""
                UPDATE inventory.stock
                SET available = available + :qty, reserved = reserved - :qty, updated_at = now()
                WHERE store_id = :storeId AND product_id = :productId
                RETURNING available
                """)
                .param("qty", res.qty())
                .param("storeId", res.storeId())
                .param("productId", res.productId())
                .query(Integer.class)
                .single();

        writeOutbox("STOCK_RELEASED", res.storeId(), res.productId(), res.qty(), remaining, reservationId.toString());
    }

    public ReservationView getReservation(UUID reservationId) {
        return jdbc.sql("""
                SELECT id, store_id, product_id, user_id, qty, status, expires_at
                FROM inventory.reservations WHERE id = :id
                """)
                .param("id", reservationId)
                .query(ReservationView.class)
                .optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Reservation not found"));
    }

    private ReservationView findReservationForUpdate(UUID id) {
        return jdbc.sql("""
                SELECT id, store_id, product_id, user_id, qty, status, expires_at
                FROM inventory.reservations WHERE id = :id FOR UPDATE
                """)
                .param("id", id)
                .query(ReservationView.class)
                .optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Reservation not found"));
    }

    private void writeOutbox(String eventType, String storeId, String productId,
                             int deltaQty, int availableStock, String reservationId) {
        UUID eventId = UUID.randomUUID();
        InventoryEvent event = new InventoryEvent(
                eventId.toString(),
                eventType,
                storeId,
                productId,
                deltaQty,
                availableStock,
                reservationId,
                MDC.get(CorrelationIdFilter.MDC_KEY),
                Instant.now()
        );
        String json = objectMapper.writeValueAsString(event);
        jdbc.sql("""
                INSERT INTO inventory.outbox_events (id, partition_key, event_type, payload)
                VALUES (:id, :key, :type, CAST(:payload AS jsonb))
                """)
                .param("id", eventId)
                .param("key", storeId + ":" + productId)
                .param("type", eventType)
                .param("payload", json)
                .update();
    }

    public record ReservationView(
            UUID id, String storeId, String productId, String userId, int qty, String status, Instant expiresAt
    ) {}

    @Transactional
    public ReservationResult reserveWithFallback(String requestedStoreId, String productId,
                                                 String userId, int qty, boolean allowFallback) {
        if (qty <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "qty must be positive");
        }

        // 1. Try requested store first
        UUID primaryId = tryAtomicReserve(requestedStoreId, productId, userId, qty);
        if (primaryId != null) {
            return new ReservationResult(primaryId, requestedStoreId, false, 0.0);
        }

        if (!allowFallback) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Sold out");
        }

        // 2. Find nearest dark stores with available stock using Haversine distance (km)
        List<NearbyStore> candidates = jdbc.sql("""
            SELECT s2.id AS store_id,
                   (6371 * acos(
                       LEAST(1.0, GREATEST(-1.0,
                           cos(radians(s1.lat)) * cos(radians(s2.lat)) *
                           cos(radians(s2.lng) - radians(s1.lng)) +
                           sin(radians(s1.lat)) * sin(radians(s2.lat))
                       ))
                   )) AS distance_km
            FROM inventory.stores s1
            JOIN inventory.stores s2 ON s2.id <> s1.id
            JOIN inventory.stock st ON st.store_id = s2.id AND st.product_id = :productId
            WHERE s1.id = :storeId
              AND st.available >= :qty
            ORDER BY distance_km ASC
            LIMIT 5
            """)
                .param("storeId", requestedStoreId)
                .param("productId", productId)
                .param("qty", qty)
                .query(NearbyStore.class)
                .list();

        for (NearbyStore candidate : candidates) {
            UUID fallbackId = tryAtomicReserve(candidate.storeId(), productId, userId, qty);
            if (fallbackId != null) {
                double roundedKm = Math.round(candidate.distanceKm() * 100.0) / 100.0;
                return new ReservationResult(fallbackId, candidate.storeId(), true, roundedKm);
            }
        }

        throw new ResponseStatusException(HttpStatus.CONFLICT, "Sold out across requested and nearby stores");
    }

    private UUID tryAtomicReserve(String storeId, String productId, String userId, int qty) {
        var remainingOpt = jdbc.sql("""
            UPDATE inventory.stock
            SET available = available - :qty,
                reserved = reserved + :qty,
                updated_at = now()
            WHERE store_id = :storeId
              AND product_id = :productId
              AND available >= :qty
            RETURNING available
            """)
                .param("qty", qty)
                .param("storeId", storeId)
                .param("productId", productId)
                .query(Integer.class)
                .optional();

        if (remainingOpt.isEmpty()) {
            return null;
        }

        UUID reservationId = UUID.randomUUID();
        Instant expiresAt = Instant.now().plusSeconds(reservationTtlSeconds);

        jdbc.sql("""
            INSERT INTO inventory.reservations (id, store_id, product_id, user_id, qty, status, expires_at)
            VALUES (:id, :storeId, :productId, :userId, :qty, 'RESERVED', :expiresAt)
            """)
                .param("id", reservationId)
                .param("storeId", storeId)
                .param("productId", productId)
                .param("userId", userId)
                .param("qty", qty)
                .param("expiresAt", Timestamp.from(expiresAt))
                .update();

        writeOutbox("STOCK_RESERVED", storeId, productId, -qty, remainingOpt.get(), reservationId.toString());
        return reservationId;
    }

    public record NearbyStore(String storeId, double distanceKm) {}
    public record ReservationResult(UUID reservationId, String fulfilledStoreId, boolean fallbackUsed, double distanceKm) {}
}