package com.blinkut.inventory.spike;

public class SpikeProtectionException extends RuntimeException {
    private final long retryAfterSeconds;
    private final String reason;
    private final Long queuePosition;

    public SpikeProtectionException(String reason, long retryAfterSeconds, Long queuePosition) {
        super(reason);
        this.reason = reason;
        this.retryAfterSeconds = Math.max(1, retryAfterSeconds);
        this.queuePosition = queuePosition;
    }

    public long getRetryAfterSeconds() { return retryAfterSeconds; }
    public String getReason() { return reason; }
    public Long getQueuePosition() { return queuePosition; }
}
