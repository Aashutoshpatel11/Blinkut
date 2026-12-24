package com.blinkut.inventory.worker;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Component
public class OutboxPublisher {

    private static final Logger log = LoggerFactory.getLogger(OutboxPublisher.class);
    private static final String TOPIC = "inventory.events";

    private final JdbcClient jdbc;
    private final KafkaTemplate<String, String> kafkaTemplate;

    public OutboxPublisher(JdbcClient jdbc, KafkaTemplate<String, String> kafkaTemplate) {
        this.jdbc = jdbc;
        this.kafkaTemplate = kafkaTemplate;
    }

    @Scheduled(fixedDelay = 500)
    @Transactional
    public void publishPendingEvents() {
        List<OutboxRow> rows = jdbc.sql("""
                SELECT id, partition_key, payload::text AS payload
                FROM inventory.outbox_events
                WHERE published = FALSE
                ORDER BY created_at ASC
                LIMIT 100
                FOR UPDATE SKIP LOCKED
                """)
                .query(OutboxRow.class)
                .list();

        for (OutboxRow row : rows) {
            try {
                kafkaTemplate.send(TOPIC, row.partitionKey(), row.payload()).get();
                jdbc.sql("UPDATE inventory.outbox_events SET published = TRUE WHERE id = :id")
                        .param("id", row.id())
                        .update();
            } catch (Exception e) {
                log.error("Failed to publish outbox event {}", row.id(), e);
                break; // Preserve per-partition ordering on transient broker failure
            }
        }
    }

    public record OutboxRow(UUID id, String partitionKey, String payload) {}
}