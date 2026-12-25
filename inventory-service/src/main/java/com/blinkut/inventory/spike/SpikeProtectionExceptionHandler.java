package com.blinkut.inventory.spike;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.util.LinkedHashMap;
import java.util.Map;

@RestControllerAdvice
public class SpikeProtectionExceptionHandler {

    @ExceptionHandler(SpikeProtectionException.class)
    public ResponseEntity<Map<String, Object>> handleSpike(SpikeProtectionException ex) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("error", "TOO_MANY_REQUESTS");
        body.put("reason", ex.getReason());
        body.put("retry_after_seconds", ex.getRetryAfterSeconds());

        if (ex.getQueuePosition() != null) {
            body.put("queue_position", ex.getQueuePosition());
        }

        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, String.valueOf(ex.getRetryAfterSeconds()))
                .body(body);
    }
}
