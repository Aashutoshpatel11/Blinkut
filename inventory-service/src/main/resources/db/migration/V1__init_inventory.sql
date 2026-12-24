CREATE TABLE IF NOT EXISTS inventory.stock (
                                               store_id   VARCHAR(64) NOT NULL,
    product_id VARCHAR(64) NOT NULL,
    available  INT NOT NULL CHECK (available >= 0),
    reserved   INT NOT NULL DEFAULT 0 CHECK (reserved >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (store_id, product_id)
    );

CREATE TABLE IF NOT EXISTS inventory.reservations (
                                                      id         UUID PRIMARY KEY,
                                                      store_id   VARCHAR(64) NOT NULL,
    product_id VARCHAR(64) NOT NULL,
    user_id    VARCHAR(64) NOT NULL,
    qty        INT NOT NULL CHECK (qty > 0),
    status     VARCHAR(20) NOT NULL, -- RESERVED, CONFIRMED, RELEASED, EXPIRED
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_reservations_expiry
    ON inventory.reservations (status, expires_at);

CREATE TABLE IF NOT EXISTS inventory.outbox_events (
                                                       id            UUID PRIMARY KEY,
                                                       partition_key VARCHAR(128) NOT NULL,
    event_type    VARCHAR(64) NOT NULL,
    payload       JSONB NOT NULL,
    published     BOOLEAN NOT NULL DEFAULT FALSE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    );

CREATE INDEX IF NOT EXISTS idx_outbox_unpublished
    ON inventory.outbox_events (published, created_at)
    WHERE published = FALSE;