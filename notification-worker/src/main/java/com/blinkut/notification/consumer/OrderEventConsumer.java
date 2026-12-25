package com.blinkut.notification.consumer;

import com.blinkut.common.events.OrderEvent;
import com.blinkut.common.web.CorrelationIdFilter;
import com.blinkut.notification.service.NotificationService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.kafka.annotation.DltHandler;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.annotation.RetryableTopic;
import org.springframework.kafka.retrytopic.DltStrategy;
import org.springframework.kafka.support.KafkaHeaders;
import org.springframework.messaging.handler.annotation.Header;
import org.springframework.kafka.annotation.BackOff;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
public class OrderEventConsumer {

    private static final Logger log = LoggerFactory.getLogger(OrderEventConsumer.class);

    private final NotificationService notificationService;
    private final ObjectMapper objectMapper;

    public OrderEventConsumer(NotificationService notificationService, ObjectMapper objectMapper) {
        this.notificationService = notificationService;
        this.objectMapper = objectMapper;
    }

    @RetryableTopic(
            attempts = "3",
            backOff = @BackOff(delay = 1000, multiplier = 2.0),
            dltTopicSuffix = ".dlt",
            dltStrategy = DltStrategy.FAIL_ON_ERROR
    )

    @KafkaListener(topics = "order.events", groupId = "notification-worker-group")
    public void onOrderEvent(String payload) {
        try {
            OrderEvent event = objectMapper.readValue(payload, OrderEvent.class);
            if (event.correlationId() != null) {
                MDC.put(CorrelationIdFilter.MDC_KEY, event.correlationId());
            }
            notificationService.processOrderEvent(event);
        } catch (Exception e) {
            log.warn("Order event processing failed (will retry / route to DLT): {}", e.getMessage());
            throw new RuntimeException("Failed to process order event", e);
        } finally {
            MDC.remove(CorrelationIdFilter.MDC_KEY);
        }
    }

    @DltHandler
    public void handleDlt(
            String payload,
            @Header(value = KafkaHeaders.ORIGINAL_TOPIC, defaultValue = "order.events") String originalTopic,
            @Header(value = KafkaHeaders.RECEIVED_KEY, required = false) String key,
            @Header(value = KafkaHeaders.EXCEPTION_MESSAGE, required = false) String errorMessage) {
        log.error("Message routed to DLT from topic={} key={} error={}", originalTopic, key, errorMessage);
        notificationService.recordDeadLetter(originalTopic, key, payload, errorMessage);
    }
}