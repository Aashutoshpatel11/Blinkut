package com.blinkut.checkout.client;

import com.blinkut.common.web.CorrelationIdFilter;
import org.slf4j.MDC;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.UUID;

@Component
public class InventoryClient {

    private final RestClient restClient;

    public InventoryClient(RestClient inventoryRestClient) {
        this.restClient = inventoryRestClient;
    }

    public ReservationDto getReservation(UUID reservationId) {
        try {
            return restClient.get()
                    .uri("/internal/inventory/reservations/{id}", reservationId)
                    .header(CorrelationIdFilter.HEADER, correlationId())
                    .retrieve()
                    .body(ReservationDto.class);
        } catch (HttpClientErrorException.NotFound e) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Reservation not found");
        }
    }

    public void confirmReservation(UUID reservationId) {
        restClient.post()
                .uri("/internal/inventory/reservations/{id}/confirm", reservationId)
                .header(CorrelationIdFilter.HEADER, correlationId())
                .retrieve()
                .toBodilessEntity();
    }

    public void releaseReservation(UUID reservationId) {
        restClient.post()
                .uri("/internal/inventory/reservations/{id}/release", reservationId)
                .header(CorrelationIdFilter.HEADER, correlationId())
                .retrieve()
                .toBodilessEntity();
    }

    private String correlationId() {
        String cid = MDC.get(CorrelationIdFilter.MDC_KEY);
        return cid != null ? cid : "";
    }

    public record ReservationDto(
            UUID id, String storeId, String productId, String userId, int qty, String status, Instant expiresAt
    ) {}
}