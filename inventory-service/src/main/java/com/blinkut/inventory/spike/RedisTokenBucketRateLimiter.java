package com.blinkut.inventory.spike;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.List;

@Component
public class RedisTokenBucketRateLimiter {

    // Atomic Lua token bucket: returns {allowed (1|0), retryAfterSeconds}
    private static final String TOKEN_BUCKET_LUA = """
            local key = KEYS[1]
            local capacity = tonumber(ARGV[1])
            local refill_rate = tonumber(ARGV[2])
            local now_ms = tonumber(ARGV[3])
            local requested = tonumber(ARGV[4])

            local data = redis.call('HMGET', key, 'tokens', 'ts')
            local tokens = tonumber(data[1])
            local last_ts = tonumber(data[2])

            if tokens == nil then
                tokens = capacity
                last_ts = now_ms
            else
                local elapsed_sec = math.max(0, (now_ms - last_ts) / 1000.0)
                tokens = math.min(capacity, tokens + (elapsed_sec * refill_rate))
                last_ts = now_ms
            end

            local allowed = 0
            local retry_after = 0
            if tokens >= requested then
                tokens = tokens - requested
                allowed = 1
            else
                local deficit = requested - tokens
                retry_after = math.ceil(deficit / math.max(refill_rate, 0.001))
            end

            redis.call('HMSET', key, 'tokens', tokens, 'ts', last_ts)
            redis.call('PEXPIRE', key, math.ceil((capacity / math.max(refill_rate, 0.001)) * 2000) + 5000)
            return {allowed, retry_after}
            """;

    private final StringRedisTemplate redis;
    private final DefaultRedisScript<List> script;
    private final boolean enabled;
    private final int userCapacity;
    private final int userRefill;
    private final int productCapacity;
    private final int productRefill;

    public RedisTokenBucketRateLimiter(
            StringRedisTemplate redis,
            @Value("${blinkut.spike.rate-limit.enabled:true}") boolean enabled,
            @Value("${blinkut.spike.rate-limit.user-capacity:10}") int userCapacity,
            @Value("${blinkut.spike.rate-limit.user-refill-per-sec:5}") int userRefill,
            @Value("${blinkut.spike.rate-limit.product-capacity:500}") int productCapacity,
            @Value("${blinkut.spike.rate-limit.product-refill-per-sec:250}") int productRefill) {
        this.redis = redis;
        this.enabled = enabled;
        this.userCapacity = userCapacity;
        this.userRefill = userRefill;
        this.productCapacity = productCapacity;
        this.productRefill = productRefill;
        this.script = new DefaultRedisScript<>(TOKEN_BUCKET_LUA, List.class);
    }

    public void checkLimit(String userId, String storeId, String productId) {
        if (!enabled) return;

        // 1. Per-user bucket (stops single-user bots/retries)
        consume("rl:user:" + userId, userCapacity, userRefill, "USER_RATE_LIMITED");

        // 2. Per-product bucket (protects Postgres hot row under flash spike)
        consume("rl:prod:" + storeId + ":" + productId, productCapacity, productRefill, "PRODUCT_RATE_LIMITED");
    }

    private void consume(String key, int capacity, int refillPerSec, String reason) {
        List<?> result = redis.execute(
                script,
                List.of(key),
                String.valueOf(capacity),
                String.valueOf(refillPerSec),
                String.valueOf(Instant.now().toEpochMilli()),
                "1"
        );
        if (result == null || result.size() < 2) return;

        long allowed = ((Number) result.get(0)).longValue();
        long retryAfter = ((Number) result.get(1)).longValue();
        if (allowed == 0) {
            throw new SpikeProtectionException(reason, retryAfter, null);
        }
    }
}