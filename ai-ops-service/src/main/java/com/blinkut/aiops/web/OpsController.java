package com.blinkut.aiops.web;

import com.blinkut.aiops.client.TelemetryClient;
import com.blinkut.aiops.service.GeminiOpsCopilot;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
public class OpsController {

    private final GeminiOpsCopilot copilot;
    private final TelemetryClient telemetry;

    public OpsController(GeminiOpsCopilot copilot, TelemetryClient telemetry) {
        this.copilot = copilot;
        this.telemetry = telemetry;
    }

    // Human / UI / Curl AI Ops Copilot endpoint
    @PostMapping("/api/ops/ask")
    public Map<String, Object> ask(@RequestBody AskRequest req) {
        return copilot.diagnose(req.question(), req.service());
    }

    // MCP JSON-RPC 2.0 endpoint (tools/list and tools/call)
    @PostMapping("/mcp")
    public Map<String, Object> mcp(@RequestBody Map<String, Object> rpc) {
        Object id = rpc.get("id");
        String method = String.valueOf(rpc.get("method"));

        if ("tools/list".equals(method)) {
            return Map.of("jsonrpc", "2.0", "id", id, "result", Map.of("tools", List.of(
                    Map.of("name", "query_prometheus", "description", "Run a PromQL query against Blinkut metrics"),
                    Map.of("name", "query_loki", "description", "Run a LogQL query against Blinkut service logs"),
                    Map.of("name", "get_red_metrics", "description", "Get RED metrics snapshot for a service")
            )));
        }

        if ("tools/call".equals(method)) {
            @SuppressWarnings("unchecked")
            Map<String, Object> params = (Map<String, Object>) rpc.get("params");
            String name = String.valueOf(params.get("name"));
            @SuppressWarnings("unchecked")
            Map<String, Object> args = (Map<String, Object>) params.getOrDefault("arguments", Map.of());

            String text = switch (name) {
                case "query_prometheus" -> telemetry.queryPrometheus(String.valueOf(args.get("query")));
                case "query_loki" -> telemetry.queryLoki(String.valueOf(args.get("query")), 15, 30);
                case "get_red_metrics" -> telemetry.getRedMetricsSnapshot((String) args.get("service"));
                default -> "Unknown tool: " + name;
            };

            return Map.of("jsonrpc", "2.0", "id", id, "result", Map.of(
                    "content", List.of(Map.of("type", "text", "text", text))
            ));
        }

        return Map.of("jsonrpc", "2.0", "id", id, "result", Map.of("status", "ok"));
    }

    public record AskRequest(String question, String service) {}
}