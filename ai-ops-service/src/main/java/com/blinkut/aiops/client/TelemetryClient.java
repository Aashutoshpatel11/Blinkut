package com.blinkut.aiops.client;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

@Component
public class TelemetryClient {

    private final RestClient promClient;
    private final RestClient lokiClient;

    public TelemetryClient(@Value("${blinkut.ops.prometheus-url}") String promUrl,
                           @Value("${blinkut.ops.loki-url}") String lokiUrl) {
        this.promClient = RestClient.builder().baseUrl(promUrl).build();
        this.lokiClient = RestClient.builder().baseUrl(lokiUrl).build();
    }

    public String queryPrometheus(String promQl) {
        try {
            return promClient.get()
                    .uri(uriBuilder -> uriBuilder
                            .path("/api/v1/query")
                            .queryParam("query", "{q}")
                            .build(promQl))
                    .retrieve()
                    .body(String.class);
        } catch (Exception e) {
            return "{\"error\": \"Prometheus query failed: " + e.getMessage() + "\"}";
        }
    }

    public String queryLoki(String logQl, int minutesBack, int limit) {
        try {
            Instant end = Instant.now();
            Instant start = end.minus(Math.max(1, minutesBack), ChronoUnit.MINUTES);
            return lokiClient.get()
                    .uri(uriBuilder -> uriBuilder
                            .path("/loki/api/v1/query_range")
                            .queryParam("query", "{q}")
                            .queryParam("start", start.toEpochMilli() * 1_000_000L)
                            .queryParam("end", end.toEpochMilli() * 1_000_000L)
                            .queryParam("limit", Math.min(Math.max(1, limit), 100))
                            .build(logQl))
                    .retrieve()
                    .body(String.class);
        } catch (Exception e) {
            return "{\"error\": \"Loki query failed: " + e.getMessage() + "\"}";
        }
    }

    public String getRedMetricsSnapshot(String serviceName) {
        String filter = (serviceName == null || serviceName.isBlank())
                ? ""
                : "application=\"" + serviceName + "\"";

        String rps = queryPrometheus("sum by (application, uri, status) (rate(http_server_requests_seconds_count{" + filter + "}[5m]))");
        String errors = queryPrometheus("sum by (application, uri, status) (increase(http_server_requests_seconds_count{" + filter + (filter.isEmpty() ? "" : ",") + "status=~\"4..|5..\"}[15m]))");
        String p95 = queryPrometheus("histogram_quantile(0.95, sum by (application, le) (rate(http_server_requests_seconds_bucket{" + filter + "}[5m])))");

        return """
                === PROMETHEUS RED METRICS ===
                RPS (5m): %s
                Errors 4xx/5xx (15m): %s
                p95 Latency (5m): %s
                """.formatted(rps, errors, p95);
    }
}