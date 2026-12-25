CREATE TABLE IF NOT EXISTS catalog.store_products (
                                                      store_id        VARCHAR(64) NOT NULL,
    product_id      VARCHAR(64) NOT NULL,
    name            VARCHAR(128) NOT NULL,
    available_stock INT NOT NULL DEFAULT 0,
    is_flash        BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (store_id, product_id)
    );

CREATE TABLE IF NOT EXISTS catalog.processed_events (
                                                        event_id     VARCHAR(128) PRIMARY KEY,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

CREATE TABLE IF NOT EXISTS catalog.sales_velocity (
                                                      store_id     VARCHAR(64) NOT NULL,
    product_id   VARCHAR(64) NOT NULL,
    window_start TIMESTAMPTZ NOT NULL,
    units_sold   INT NOT NULL DEFAULT 0,
    PRIMARY KEY (store_id, product_id, window_start)
    );

CREATE INDEX IF NOT EXISTS idx_sales_velocity_window
    ON catalog.sales_velocity (window_start DESC);