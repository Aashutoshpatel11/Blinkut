CREATE TABLE IF NOT EXISTS notifications.notification_log (
                                                              id         UUID PRIMARY KEY,
                                                              order_id   VARCHAR(64) NOT NULL,
    user_id    VARCHAR(64) NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    message    TEXT NOT NULL,
    status     VARCHAR(24) NOT NULL DEFAULT 'SENT',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

CREATE TABLE IF NOT EXISTS notifications.processed_events (
                                                              event_id     VARCHAR(128) PRIMARY KEY,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

CREATE TABLE IF NOT EXISTS notifications.dlq_messages (
                                                          id             UUID PRIMARY KEY,
                                                          original_topic VARCHAR(128) NOT NULL,
    message_key    VARCHAR(128),
    payload        TEXT NOT NULL,
    error_message  TEXT,
    replayed       BOOLEAN NOT NULL DEFAULT FALSE,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    replayed_at    TIMESTAMPTZ
    );

CREATE INDEX IF NOT EXISTS idx_dlq_unreplayed
    ON notifications.dlq_messages (replayed, created_at)
    WHERE replayed = FALSE;