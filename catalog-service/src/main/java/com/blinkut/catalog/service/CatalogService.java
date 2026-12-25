package com.blinkut.catalog.service;

import com.blinkut.common.events.InventoryEvent;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Set;

@Service
public class CatalogService {

    private static final String CACHE_PREFIX = "catalog:store:";

    private final JdbcClient jdbc;
    private final StringRedisTemplate redis;
    private final ObjectMapper objectMapper;
    private final Duration cacheTtl;

    public CatalogService(JdbcClient jdbc,
                          StringRedisTemplate redis,
                          ObjectMapper objectMapper,
                          @Value("${blinkut.catalog.cache-ttl-seconds:30}") long cacheTtlSeconds) {
        this.jdbc = jdbc;
        this.redis = redis;
        this.objectMapper = objectMapper;
        this.cacheTtl = Duration.ofSeconds(cacheTtlSeconds);
    }

    public List<ProductView> getStoreProducts(String storeId) {
        String key = CACHE_PREFIX + storeId;
        String cached = redis.opsForValue().get(key);
        if (cached != null) {
            return objectMapper.readValue(cached, new TypeReference<List<ProductView>>() {});
        }

        List<ProductView> products = fetchFromDb(storeId);
        redis.opsForValue().set(key, objectMapper.writeValueAsString(products), cacheTtl);
        return products;
    }

    @Transactional
    public void applyInventoryEvent(InventoryEvent event) {
        // M4: Idempotent consumer guard
        int inserted = jdbc.sql("""
                INSERT INTO catalog.processed_events (event_id)
                VALUES (:eventId)
                ON CONFLICT (event_id) DO NOTHING
                """)
                .param("eventId", event.eventId())
                .update();

        if (inserted == 0) {
            return; // Duplicate delivery
        }

        jdbc.sql("""
                INSERT INTO catalog.store_products (store_id, product_id, name, available_stock, is_flash, updated_at)
                VALUES (:storeId, :productId, :name, :stock, TRUE, now())
                ON CONFLICT (store_id, product_id)
                DO UPDATE SET available_stock = :stock, updated_at = now()
                """)
                .param("storeId", event.storeId())
                .param("productId", event.productId())
                .param("name", "Flash Product " + event.productId())
                .param("stock", event.availableStock())
                .update();

        // Bonus: Record sales velocity per minute bucket on reservations
        if ("STOCK_RESERVED".equals(event.eventType()) && event.deltaQty() < 0) {
            Instant bucket = event.occurredAt().truncatedTo(ChronoUnit.MINUTES);
            jdbc.sql("""
                    INSERT INTO catalog.sales_velocity (store_id, product_id, window_start, units_sold)
                    VALUES (:storeId, :productId, :bucket, :qty)
                    ON CONFLICT (store_id, product_id, window_start)
                    DO UPDATE SET units_sold = catalog.sales_velocity.units_sold + :qty
                    """)
                    .param("storeId", event.storeId())
                    .param("productId", event.productId())
                    .param("bucket", Timestamp.from(bucket))
                    .param("qty", Math.abs(event.deltaQty()))
                    .update();
        }

        // Active cache invalidation so read model reflects stock within seconds
        redis.delete(CACHE_PREFIX + event.storeId());
    }

    @Transactional
    public void resetReadModelForReplay() {
        jdbc.sql("TRUNCATE TABLE catalog.store_products, catalog.processed_events, catalog.sales_velocity").update();
        Set<String> keys = redis.keys(CACHE_PREFIX + "*");
        if (keys != null && !keys.isEmpty()) {
            redis.delete(keys);
        }
    }

    public List<RestockSuggestion> getRestockSuggestions(String storeId, int windowMinutes, int targetMinutesOfCover) {
        int safeWindow = Math.max(1, windowMinutes);
        int safeTarget = Math.max(5, targetMinutesOfCover);

        String sql = """
                SELECT sp.store_id,
                       sp.product_id,
                       sp.available_stock,
                       COALESCE(SUM(sv.units_sold), 0) AS units_sold_window
                FROM catalog.store_products sp
                LEFT JOIN catalog.sales_velocity sv
                  ON sv.store_id = sp.store_id
                 AND sv.product_id = sp.product_id
                 AND sv.window_start >= now() - make_interval(mins => :windowMins)
                WHERE (:storeId IS NULL OR sp.store_id = :storeId)
                GROUP BY sp.store_id, sp.product_id, sp.available_stock
                ORDER BY units_sold_window DESC, sp.available_stock ASC
                """;

        return jdbc.sql(sql)
                .param("windowMins", safeWindow)
                .param("storeId", storeId)
                .query((rs, rowNum) -> {
                    String sId = rs.getString("store_id");
                    String pId = rs.getString("product_id");
                    int available = rs.getInt("available_stock");
                    int sold = rs.getInt("units_sold_window");
                    double unitsPerMin = (double) sold / safeWindow;
                    double minutesLeft = unitsPerMin > 0 ? available / unitsPerMin : Double.POSITIVE_INFINITY;
                    int recommendedRestock = (int) Math.max(0, Math.ceil(unitsPerMin * safeTarget) - available);
                    String urgency = available == 0 ? "CRITICAL"
                            : (minutesLeft <= 10 ? "HIGH" : (minutesLeft <= 30 ? "MEDIUM" : "LOW"));

                    return new RestockSuggestion(
                            sId, pId, available, sold,
                            Math.round(unitsPerMin * 100.0) / 100.0,
                            Double.isInfinite(minutesLeft) ? null : Math.round(minutesLeft * 10.0) / 10.0,
                            recommendedRestock,
                            urgency
                    );
                })
                .list();
    }

    private List<ProductView> fetchFromDb(String storeId) {
        return jdbc.sql("""
                SELECT store_id, product_id, name, available_stock, is_flash, updated_at
                FROM catalog.store_products
                WHERE store_id = :storeId
                ORDER BY product_id ASC
                """)
                .param("storeId", storeId)
                .query(ProductView.class)
                .list();
    }

    public record ProductView(
            String storeId, String productId, String name, int availableStock, boolean isFlash, Instant updatedAt
    ) {}

    public record RestockSuggestion(
            String storeId, String productId, int availableStock, int unitsSoldInWindow,
            double unitsPerMinute, Double estimatedMinutesLeft, int recommendedRestockQty, String urgency
    ) {}
}