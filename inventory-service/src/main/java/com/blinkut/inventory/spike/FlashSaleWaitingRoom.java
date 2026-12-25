package com.blinkut.inventory.spike;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.List;

@Component
public class FlashSaleWaitingRoom {

    // KEYS[1] = active passes ZSET (member=userId, score=expiresAtMs)
    // KEYS[2] = waiting queue ZSET (member=userId, score=enqueuedAtMs)
    // Returns {admitted (1|0), queuePosition (0 if admitted)}
    private static final String WAITING_ROOM_LUA = """
            local active_key = KEYS[1]
            local queue_key  = KEYS[2]
            local user_id    = ARGV[1]
            local now_ms     = tonumber(ARGV[2])
            local max_active = tonumber(ARGV[3])
            local pass_ttl   = tonumber(ARGV[4])

            -- Evict expired passes
            redis.call('ZREMRANGEBYSCORE', active_key, '-inf', now_ms)

            -- Already holds an active pass -> allow
            if redis.call('ZSCORE', active_key, user_id) then
                return {1, 0}
            end

            local active_count = redis.call('ZCARD', active_key)

            -- Ensure user is in queue to preserve FIFO fairness
            redis.call('ZADD', queue_key, 'NX', now_ms, user_id)
            local rank = redis.call('ZRANK', queue_key, user_id)

            -- Admit if there is capacity and user is within the front slots
            if active_count < max_active and rank < (max_active - active_count) then
                redis.call('ZREM', queue_key, user_id)
                redis.call('ZADD', active_key, now_ms + pass_ttl, user_id)
                redis.call('PEXPIRE', active_key, pass_ttl * 2)
                redis.call('PEXPIRE', queue_key, 600000)
                return {1, 0}
            end

            redis.call('PEXPIRE', queue_key, 600000)
            return {0, rank + 1}
            """;

    private final StringRedisTemplate redis;
    private final DefaultRedisScript<List> script;
    private final boolean enabled;
    private final int maxActiveUsers;
    private final long passTtlMs;
    private final int admitPerSecond;

    public FlashSaleWaitingRoom(
            StringRedisTemplate redis,
            @Value("${blinkut.spike.waiting-room.enabled:true}") boolean enabled,
            @Value("${blinkut.spike.waiting-room.max-active-users:200}") int maxActiveUsers,
            @Value("${blinkut.spike.waiting-room.pass-ttl-seconds:120}") long passTtlSeconds,
            @Value("${blinkut.spike.waiting-room.admit-per-second:50}") int admitPerSecond) {
        this.redis = redis;
        this.enabled = enabled;
        this.maxActiveUsers = maxActiveUsers;
        this.passTtlMs = passTtlSeconds * 1000L;
        this.admitPerSecond = Math.max(1, admitPerSecond);
        this.script = new DefaultRedisScript<>(WAITING_ROOM_LUA, List.class);
    }

    public void checkAdmission(String storeId, String productId, String userId) {
        if (!enabled) return;

        String suffix = storeId + ":" + productId;
        List<?> result = redis.execute(
                script,
                List.of("wr:active:" + suffix, "wr:queue:" + suffix),
                userId,
                String.valueOf(Instant.now().toEpochMilli()),
                String.valueOf(maxActiveUsers),
                String.valueOf(passTtlMs)
        );
        if (result == null || result.size() < 2) return;

        long admitted = ((Number) result.get(0)).longValue();
        long position = ((Number) result.get(1)).longValue();
        if (admitted == 0) {
            long retryAfter = Math.max(1, (long) Math.ceil((double) position / admitPerSecond));
            throw new SpikeProtectionException("WAITING_ROOM_QUEUED", retryAfter, position);
        }
    }
}