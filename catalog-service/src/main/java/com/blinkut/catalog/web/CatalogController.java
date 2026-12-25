package com.blinkut.catalog.web;

import com.blinkut.catalog.consumer.InventoryEventConsumer;
import com.blinkut.catalog.service.CatalogService;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
public class CatalogController {

    private final CatalogService catalogService;
    private final InventoryEventConsumer consumer;

    public CatalogController(CatalogService catalogService, InventoryEventConsumer consumer) {
        this.catalogService = catalogService;
        this.consumer = consumer;
    }

    // M1 / M4 / M5: Cached CQRS read endpoint
    @GetMapping("/api/stores/{storeId}/products")
    public List<CatalogService.ProductView> getStoreProducts(@PathVariable String storeId) {
        return catalogService.getStoreProducts(storeId);
    }

    // M4: Replay read model from Redpanda offset 0
    @PostMapping("/api/catalog/admin/replay")
    public Map<String, Object> replayFromEvents() {
        int partitions = consumer.triggerReplayFromBeginning();
        return Map.of("status", "REPLAY_TRIGGERED", "partitions_reset", partitions);
    }

    // Bonus: Restock suggestions based on sales velocity
    @GetMapping("/api/catalog/restock-suggestions")
    public List<CatalogService.RestockSuggestion> getRestockSuggestions(
            @RequestParam(required = false) String storeId,
            @RequestParam(defaultValue = "15") int windowMinutes,
            @RequestParam(defaultValue = "60") int targetMinutesOfCover) {
        return catalogService.getRestockSuggestions(storeId, windowMinutes, targetMinutesOfCover);
    }
}