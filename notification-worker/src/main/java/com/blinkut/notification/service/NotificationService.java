package com.blinkut.notification.service;

import com.blinkut.common.events.OrderEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class NotificationService {

    private static final Logger log = LoggerFactory.getLogger(NotificationService.class);

    private final JdbcClient jdbc;
    private final KafkaTemplate<String, String> kafkaTemplate;

    public NotificationService(JdbcClient jdbc, KafkaTemplate<String, String> kafkaTemplate) {
        this.jdbc = jdbc;
        this.kafkaTemplate = kafkaTemplate;
    }

    @Transactional
    public void processOrderEvent(OrderEvent event) {
        // Only notify on terminal states
        if (!"ORDER_CONFIRMED".equals(event.eventType()) && !"ORDER_CANCELLED".equals(event.eventType())) {
            return;
        }

        // M4: Idempotent consumer guard
        int inserted = jdbc.sql("""
                INSERT INTO notifications.processed_events (event_id)
                VALUES (:eventId)
                ON CONFLICT (event_id) DO NOTHING
                """)
                .param("eventId", event.eventId())
                .update();

        if (inserted == 0) {
            return; // Duplicate delivery
        }

        String message = "ORDER_CONFIRMED".equals(event.eventType())
                ? "Order %s confirmed for %dx %s at %s".formatted(event.orderId(), event.qty(), event.productId(), event.storeId())
                : "Order %s cancelled (reason: %s)".formatted(event.orderId(), event.reason());

        jdbc.sql("""
                INSERT INTO notifications.notification_log (id, order_id, user_id, event_type, message, status)
                VALUES (:id, :orderId, :userId, :eventType, :message, 'SENT')
                """)
                .param("id", UUID.randomUUID())
                .param("orderId", event.orderId())
                .param("userId", event.userId())
                .param("eventType", event.eventType())
                .param("message", message)
                .update();

        log.info("Notification dispatched -> user={} order={} type={}", event.userId(), event.orderId(), event.eventType());
    }

    @Transactional
    public void recordDeadLetter(String originalTopic, String key, String payload, String errorMessage) {
        jdbc.sql("""
                INSERT INTO notifications.dlq_messages (id, original_topic, message_key, payload, error_message)
                VALUES (:id, :topic, :key, :payload, :error)
                """)
                .param("id", UUID.randomUUID())
                .param("topic", originalTopic)
                .param("key", key)
                .param("payload", payload)
                .param("error", errorMessage)
                .update();
    }

    public List<DlqRecord> listUnreplayedDlq() {
        return jdbc.sql("""
                SELECT id, original_topic, message_key, payload, error_message, replayed, created_at
                FROM notifications.dlq_messages
                WHERE replayed = FALSE
                ORDER BY created_at ASC
                """)
                .query(DlqRecord.class)
                .list();
    }

    @Transactional
    public int replayAllDlq() {
        List<DlqRecord> pending = listUnreplayedDlq();
        int replayed = 0;

        for (DlqRecord rec : pending) {
            try {
                kafkaTemplate.send(rec.originalTopic(), rec.messageKey(), rec.payload()).get();
                jdbc.sql("""
                        UPDATE notifications.dlq_messages
                        SET replayed = TRUE, replayed_at = now()
                        WHERE id = :id
                        """)
                        .param("id", rec.id())
                        .update();
                replayed++;
            } catch (Exception e) {
                log.error("Failed to replay DLQ message {}", rec.id(), e);
            }
        }
        return replayed;
    }

    public List<NotificationView> listRecentNotifications(int limit) {
        return jdbc.sql("""
                SELECT id, order_id, user_id, event_type, message, status, created_at
                FROM notifications.notification_log
                ORDER BY created_at DESC
                LIMIT :limit
                """)
                .param("limit", Math.min(Math.max(1, limit), 100))
                .query(NotificationView.class)
                .list();
    }

    public record DlqRecord(
            UUID id, String originalTopic, String messageKey, String payload,
            String errorMessage, boolean replayed, Instant createdAt
    ) {}

    public record NotificationView(
            UUID id, String orderId, String userId, String eventType,
            String message, String status, Instant createdAt
    ) {}
}