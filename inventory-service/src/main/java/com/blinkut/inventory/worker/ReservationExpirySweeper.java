package com.blinkut.inventory.worker;

import com.blinkut.inventory.service.InventoryService;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.UUID;

@Component
public class ReservationExpirySweeper {

    private final JdbcClient jdbc;
    private final InventoryService inventoryService;

    public ReservationExpirySweeper(JdbcClient jdbc, InventoryService inventoryService) {
        this.jdbc = jdbc;
        this.inventoryService = inventoryService;
    }

    @Scheduled(fixedDelay = 5000)
    public void expireStaleReservations() {
        List<UUID> expiredIds = jdbc.sql("""
                SELECT id FROM inventory.reservations
                WHERE status = 'RESERVED' AND expires_at < now()
                LIMIT 100
                """)
                .query(UUID.class)
                .list();

        for (UUID id : expiredIds) {
            inventoryService.release(id, "EXPIRED");
        }
    }
}