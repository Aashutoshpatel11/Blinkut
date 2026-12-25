CREATE TABLE IF NOT EXISTS checkout.orders (
                                               id              UUID PRIMARY KEY,
                                               reservation_id  UUID NOT NULL UNIQUE,
                                               user_id         VARCHAR(64) NOT NULL,
    store_id        VARCHAR(64) NOT NULL,
    product_id      VARCHAR(64) NOT NULL,
    qty             INT NOT NULL,
    idempotency_key VARCHAR(128) NOT NULL UNIQUE,
    status          VARCHAR(24) NOT NULL, -- PENDING, CONFIRMED, CANCELLED
    failure_reason  VARCHAR(255),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_orders_pending_timeout
    ON checkout.orders (status, created_at)
    WHERE status = 'PENDING';

CREATE TABLE IF NOT EXISTS checkout.payment_webhooks (
                                                         event_id     VARCHAR(128) PRIMARY KEY,
    order_id     UUID NOT NULL,
    status       VARCHAR(32) NOT NULL,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

CREATE TABLE IF NOT EXISTS checkout.outbox_events (
                                                      id            UUID PRIMARY KEY,
                                                      partition_key VARCHAR(128) NOT NULL,
    event_type    VARCHAR(64) NOT NULL,
    payload       JSONB NOT NULL,
    published     BOOLEAN NOT NULL DEFAULT FALSE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_checkout_outbox_unpublished
    ON checkout.outbox_events (published, created_at)
    WHERE published = FALSE;