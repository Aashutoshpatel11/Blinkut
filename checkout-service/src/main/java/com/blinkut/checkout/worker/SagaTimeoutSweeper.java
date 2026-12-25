package com.blinkut.checkout.worker;

import com.blinkut.checkout.service.CheckoutService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
public class SagaTimeoutSweeper {

    private final JdbcClient jdbc;
    private final CheckoutService checkoutService;
    private final long timeoutSeconds;

    public SagaTimeoutSweeper(JdbcClient jdbc,
                              CheckoutService checkoutService,
                              @Value("${blinkut.saga.timeout-seconds:300}") long timeoutSeconds) {
        this.jdbc = jdbc;
        this.checkoutService = checkoutService;
        this.timeoutSeconds = timeoutSeconds;
    }

    @Scheduled(fixedDelay = 10000)
    public void cancelTimedOutOrders() {
        List<CheckoutService.OrderView> stale = jdbc.sql("""
                SELECT id, reservation_id, user_id, store_id, product_id, qty, status, failure_reason
                FROM checkout.orders
                WHERE status = 'PENDING'
                  AND created_at < now() - make_interval(secs => :timeout)
                LIMIT 50
                """)
                .param("timeout", timeoutSeconds)
                .query(CheckoutService.OrderView.class)
                .list();

        for (var order : stale) {
            checkoutService.compensateOrder(order, "PAYMENT_TIMEOUT");
        }
    }
}