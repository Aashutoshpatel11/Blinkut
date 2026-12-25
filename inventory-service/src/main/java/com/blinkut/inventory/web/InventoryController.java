package com.blinkut.inventory.web;

import com.blinkut.common.security.JwtUtil;
import com.blinkut.inventory.service.InventoryService;
import com.blinkut.inventory.spike.FlashSaleWaitingRoom;
import com.blinkut.inventory.spike.RedisTokenBucketRateLimiter;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;
import java.util.UUID;

@RestController
public class InventoryController {

    private final InventoryService inventoryService;
    private final JwtUtil jwtUtil;
    private final RedisTokenBucketRateLimiter rateLimiter;
    private final FlashSaleWaitingRoom waitingRoom;

    public InventoryController(InventoryService inventoryService, JwtUtil jwtUtil, RedisTokenBucketRateLimiter rateLimiter, FlashSaleWaitingRoom waitingRoom) {
        this.inventoryService = inventoryService;
        this.jwtUtil = jwtUtil;
        this.rateLimiter = rateLimiter;
        this.waitingRoom = waitingRoom;
    }

    @PostMapping("/api/cart/reserve")
    public Map<String, Object> reserve(
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authHeader,
            @RequestBody ReserveRequest req) {
        String userId = extractUser(authHeader);

        rateLimiter.checkLimit(userId, req.store_id(), req.product_id());
        waitingRoom.checkAdmission(req.store_id(), req.product_id(), userId);

        boolean allowFallback = Boolean.TRUE.equals(req.allow_fallback());
        var result = inventoryService.reserveWithFallback(
                req.store_id(), req.product_id(), userId, req.qty(), allowFallback
        );

        if (result.fallbackUsed()) {
            return Map.of(
                    "reservation_id", result.reservationId().toString(),
                    "fulfilled_store_id", result.fulfilledStoreId(),
                    "fallback_used", true,
                    "distance_km", result.distanceKm()
            );
        }
        return Map.of("reservation_id", result.reservationId().toString());
    }

    public record ReserveRequest(String store_id, String product_id, int qty, Boolean allow_fallback) {}

    @GetMapping("/internal/inventory/reservations/{id}")
    public InventoryService.ReservationView getReservation(@PathVariable UUID id) {
        return inventoryService.getReservation(id);
    }

    @PostMapping("/internal/inventory/reservations/{id}/confirm")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void confirm(@PathVariable UUID id) {
        inventoryService.confirm(id);
    }

    @PostMapping("/internal/inventory/reservations/{id}/release")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void release(@PathVariable UUID id) {
        inventoryService.release(id, "RELEASED");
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

}