package com.blinkut.aiops.service;

import com.blinkut.aiops.client.TelemetryClient;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.List;
import java.util.Map;

@Service
public class GeminiOpsCopilot {

    private final TelemetryClient telemetry;
    private final ObjectMapper objectMapper;
    private final RestClient geminiClient;
    private final String apiKey;
    private final String model;

    public GeminiOpsCopilot(TelemetryClient telemetry,
                            ObjectMapper objectMapper,
                            @Value("${blinkut.ops.gemini-api-key}") String apiKey,
                            @Value("${blinkut.ops.gemini-model:gemini-2.5-flash}") String model) {
        this.telemetry = telemetry;
        this.objectMapper = objectMapper;
        this.apiKey = apiKey;
        this.model = model;
        this.geminiClient = RestClient.builder()
                .baseUrl("https://generativelanguage.googleapis.com")
                .build();
    }

    public Map<String, Object> diagnose(String question, String serviceHint) {
        String metrics = telemetry.getRedMetricsSnapshot(serviceHint);
        String logQl = (serviceHint == null || serviceHint.isBlank())
                ? "{job=~\".+\"} |= \"ERROR\""
                : "{application=\"" + serviceHint + "\"} |= \"ERROR\"";
        String logs = telemetry.queryLoki(logQl, 15, 30);

        if (apiKey == null || apiKey.isBlank()) {
            return Map.of(
                    "answer", "GEMINI_API_KEY is not set. Returning raw telemetry snapshot.",
                    "metrics", metrics,
                    "logs", logs
            );
        }

        String prompt = """
                You are an SRE AI Ops Copilot for Blinkut Flash Sale (catalog-service, inventory-service, checkout-service, notification-worker).
                Answer the operator's question concisely using ONLY the live Prometheus RED metrics and Loki error logs below.
                Cite specific HTTP status codes, endpoints, error counts, latency, and correlation IDs if present.

                Operator Question: %s

                %s

                === LOKI ERROR LOGS (last 15m) ===
                %s
                """.formatted(question, metrics, logs);

        Map<String, Object> body = Map.of(
                "contents", List.of(Map.of("parts", List.of(Map.of("text", prompt))))
        );

        String responseJson = geminiClient.post()
                .uri("/v1beta/models/{model}:generateContent?key={key}", model, apiKey)
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .retrieve()
                .body(String.class);

        JsonNode root = objectMapper.readTree(responseJson);
        String answer = root.path("candidates").path(0)
                .path("content").path("parts").path(0)
                .path("text").asString("No diagnosis returned.");

        return Map.of(
                "question", question,
                "model", model,
                "answer", answer
        );
    }
}