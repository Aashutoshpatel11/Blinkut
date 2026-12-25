package com.blinkut.catalog.consumer;

import com.blinkut.catalog.service.CatalogService;
import com.blinkut.common.events.InventoryEvent;
import com.blinkut.common.web.CorrelationIdFilter;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.listener.AbstractConsumerSeekAware;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
public class InventoryEventConsumer extends AbstractConsumerSeekAware {

    private static final Logger log = LoggerFactory.getLogger(InventoryEventConsumer.class);

    private final CatalogService catalogService;
    private final ObjectMapper objectMapper;

    public InventoryEventConsumer(CatalogService catalogService, ObjectMapper objectMapper) {
        this.catalogService = catalogService;
        this.objectMapper = objectMapper;
    }

    @KafkaListener(topics = "inventory.events", groupId = "catalog-read-model")
    public void onInventoryEvent(String payload) {
        try {
            InventoryEvent event = objectMapper.readValue(payload, InventoryEvent.class);
            if (event.correlationId() != null) {
                MDC.put(CorrelationIdFilter.MDC_KEY, event.correlationId());
            }
            catalogService.applyInventoryEvent(event);
        } catch (Exception e) {
            log.error("Failed to process inventory event: {}", payload, e);
            throw e;
        } finally {
            MDC.remove(CorrelationIdFilter.MDC_KEY);
        }
    }

    /**
     * M4: Replays inventory.events from offset 0 across all assigned partitions.
     */
    public int triggerReplayFromBeginning() {
        catalogService.resetReadModelForReplay();
        int partitionCount = getTopicsAndCallbacks().size();
        seekToBeginning();
        log.info("Triggered inventory.events replay across {} partitions", partitionCount);
        return partitionCount;
    }
}