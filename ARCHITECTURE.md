# Blinkut Flash Sale — System Architecture

## 1. High-Level Topology

## 1. High-Level Topology

```mermaid
flowchart TB
    Client(["Clients / k6 / Eval"]) -->|"HTTP + JWT"| Nginx["Nginx Gateway :8080<br/>Injects X-Correlation-Id"]

    subgraph Services["Core Microservices"]
        direction TB
        Catalog["catalog-service :8081<br/>CQRS Read Model"]
        Inventory["inventory-service :8082<br/>Source of Truth"]
        Checkout["checkout-service :8083<br/>Saga Orchestrator"]
        Notif["notification-worker :8084<br/>Async Consumer + DLQ"]

        Checkout -.->|"Sync: Validate / Confirm / Release"| Inventory
    end

    subgraph Data["Data & Event Streaming"]
        direction LR
        Redis[("Redis 7<br/>Rate Limit, Queue & Cache")]
        PG[("PostgreSQL 16<br/>4 Isolated Schemas")]
        Redpanda[("Redpanda Broker<br/>Kafka API")]
    end

    subgraph Obs["Observability & AI Ops"]
        direction TB
        AiOps["ai-ops-service :8085<br/>Gemini 2.5 Flash + MCP"]
        Prom["Prometheus :9090"]
        Promtail["Promtail"] -->|"Docker JSON Logs"| Loki["Loki :3100"]
        Grafana["Grafana :3000"] --> Prom
        Grafana --> Loki
        AiOps --> Prom
        AiOps --> Loki
    end

    %% Gateway Routing
    Nginx -->|"/api/stores, /api/catalog"| Catalog
    Nginx -->|"/api/cart, /api/eval"| Inventory
    Nginx -->|"/api/checkout, /api/payments, /api/orders"| Checkout
    Nginx -->|"/api/admin/dlq, /api/notifications"| Notif
    Nginx -->|"/api/ops, /mcp"| AiOps

    %% Cache & Database
    Catalog -->|"Cache-Aside"| Redis
    Inventory -->|"Lua Rate Limit & Waiting Room"| Redis

    Catalog -->|"Read Projection + Velocity"| PG
    Inventory -->|"ACID Stock + Outbox"| PG
    Checkout -->|"Orders + Webhooks + Outbox"| PG
    Notif -->|"Logs + Processed + DLQ"| PG

    %% Async Event Bus
    Inventory -->|"Outbox Poller"| Redpanda
    Checkout -->|"Outbox Poller"| Redpanda
    Redpanda -->|"inventory.events (store:product)"| Catalog
    Redpanda -->|"order.events (orderId)"| Notif
    Notif -->|"@RetryableTopic → .dlt"| Redpanda

    %% Metrics Scraping
    Prom -.->|"Scrapes /actuator/prometheus"| Services
```

## 2. Core Data Flows

### A. Zero-Oversell Reservation (M2 + M5)

1. **Spike Protection (Redis Lua):** Before touching PostgreSQL, `inventory-service` executes two atomic Lua scripts:
    - **Token-Bucket Rate Limiter:** Per-user (10 burst / 5 RPS) and per-product (500 burst / 250 RPS). Rejects excess with `429 Too Many Requests` + `Retry-After`.
    - **Flash-Sale Waiting Room:** Redis `ZSET` FIFO queue + active pass window. Users beyond `max-active-users` receive `429` with `queue_position` and estimated `Retry-After`.
2. **Atomic Stock Deduction (PostgreSQL):** Single ACID transaction runs:

   ```sql
   UPDATE inventory.stock
   SET available = available - :qty, reserved = reserved + :qty
   WHERE store_id = :storeId AND product_id = :productId AND available >= :qty
   RETURNING available;
   ```

   Backed by a `CHECK (available >= 0)` constraint. If 0 rows are updated, returns `409 Conflict` (or falls back to the nearest dark store via Haversine distance when `allow_fallback: true`).
3. **Transactional Outbox (M4):** Inside the same DB transaction, inserts the reservation row (with `expires_at`) and an `inventory.outbox_events` row. Zero dual-writes.
4. **TTL Sweeper:** Scheduled worker releases expired `RESERVED` rows back to `available` and emits `STOCK_RELEASED`.

### B. Checkout Saga & Compensation (M3)

1. `POST /api/checkout` requires `Idempotency-Key`. A `UNIQUE` constraint on `checkout.orders(idempotency_key)` guarantees concurrent retries return the exact same order without double-charging.
2. Validates the reservation with `inventory-service`, persists a `PENDING` order + `ORDER_CREATED` outbox event, and triggers the async mock payment provider (delayed, HMAC-signed, optionally flaky).
3. `POST /api/payments/webhook` verifies `X-Signature: t=<unix>,v1=<hex HMAC-SHA256>` with replay-window tolerance, deduplicates via `checkout.payment_webhooks(event_id PK)`, and:
    - **On `PAID`:** calls `inventory-service /confirm`, marks order `CONFIRMED`, emits `ORDER_CONFIRMED`.
    - **On `FAILED` (or `SagaTimeoutSweeper` expiry):** calls `inventory-service /release`, marks order `CANCELLED`, emits `ORDER_CANCELLED`.

### C. Event-Driven CQRS Sync & Replay (M4)

- `OutboxPublisher` polls unpublished rows using `FOR UPDATE SKIP LOCKED` and publishes to Redpanda (`acks=all`) keyed by `store_id:product_id` for strict per-product ordering.
- `catalog-service` deduplicates via `catalog.processed_events(event_id PK)`, updates `catalog.store_products` and `catalog.sales_velocity`, and actively invalidates Redis key `catalog:store:{storeId}`.
- `POST /api/catalog/admin/replay` truncates the read projection, clears Redis, and calls `seekToBeginning()` to rebuild the entire read model from Redpanda offset 0.

### D. Observability & AI Ops (M7)

- Nginx generates/propagates `X-Correlation-Id`; `CorrelationIdFilter` binds it to SLF4J MDC; Spring Boot 4.1 emits Logstash JSON logs.
- Promtail tails container logs into Loki labeled by `application`; Prometheus scrapes Micrometer RED metrics every 5s; Grafana auto-provisions `/d/blinkut-red-ops`.
- `ai-ops-service` queries Prometheus (PromQL) and Loki (LogQL) to ground Gemini 2.5 Flash diagnoses (`POST /api/ops/ask`) and exposes the same tools over JSON-RPC 2.0 (`POST /mcp`).

## 3. Walkthrough Deep-Dive

### A. Consistency Model

We use a hybrid consistency model aligned to business risk:

- **Strong Consistency (ACID / Row-Level Locking)** on the inventory write path (`inventory.stock` and `inventory.reservations`). Overselling a physical dark-store unit is unacceptable, so every reservation serializes on the Postgres row lock for `(store_id, product_id)`.
- **Eventual Consistency (Sub-Second)** on the CQRS catalog read model (`catalog-service`) and notifications (`notification-worker`), bridged by the transactional outbox + Redpanda. Stale reads by a few hundred milliseconds are safe because the write path always enforces the true stock count.

### B. Hardest Race Condition Hit

Concurrent duplicate checkouts & webhook/timeout collisions on the same reservation:

- Two simultaneous `POST /api/checkout` requests with the same `Idempotency-Key` can both pass the initial `SELECT` check before either commits. We solved this with a database `UNIQUE` constraint on `idempotency_key` and `reservation_id`, catching `DataIntegrityViolationException` and returning the winning row.
- Similarly, a delayed `PAID` webhook can arrive at the exact moment `SagaTimeoutSweeper` cancels the order. Using `SELECT ... FOR UPDATE` on `checkout.orders` and `inventory.reservations` ensures state transitions (`PENDING → CONFIRMED` vs `PENDING → CANCELLED`) are strictly serialized and idempotent.

### C. Why Redpanda Over RabbitMQ

- **Immutable Log & Offset-0 Replay (M4):** Redpanda retains the event log, allowing `catalog-service` to wipe its read model and replay from offset 0 via `seekToBeginning()`. Standard RabbitMQ queues delete messages upon acknowledgement.
- **Strict Per-Product Ordering:** Partitioning `inventory.events` by `store_id:product_id` guarantees all mutations for a product arrive in exact order at a single consumer partition.
- **Resource Efficiency:** Redpanda implements the full Kafka API (works natively with Spring Kafka and `@RetryableTopic` DLQs) in ~512 MB RAM without ZooKeeper or JVM overhead.

### D. What Breaks First at 10x Scale (30,000 RPS) & How to Evolve

1. **PostgreSQL Hot-Row Lock Contention (First Bottleneck):** At 10x traffic hammering a single flash product at one store, serializing `UPDATE inventory.stock` on one Postgres row will saturate DB connections and spike p95 latency.
    - **Fix:** Move hot-SKU atomic decrements to Redis Lua (pre-loaded stock counter) with asynchronous write-behind persistence to Postgres, or shard stock buckets across multiple sub-rows (`bucket_id 0..N`) and merge on read.
2. **Polling-Based Outbox Latency:** `SELECT ... FOR UPDATE SKIP LOCKED` every 500ms adds DB read load at high write volume.
    - **Fix:** Replace the poller with Debezium CDC tailing the Postgres WAL directly into Redpanda.
3. **Single-Node Infra:** Split the shared Postgres instance into dedicated DBs per service, scale `inventory-service` / `checkout-service` horizontally via the included Helm HPA manifests, and run a 3-node Redpanda cluster with increased partition counts.

## 4. Data Model (PostgreSQL 16 — 4 Isolated Schemas)

| Schema | Table | Key Columns & Constraints | Purpose |
|---|---|---|---|
| `inventory` | `stock` | `(store_id, product_id) PK`, `available INT CHECK (available >= 0)`, `reserved INT` | Source of truth; atomic conditional `UPDATE` prevents oversell |
| `inventory` | `reservations` | `id UUID PK`, `store_id`, `product_id`, `user_id`, `qty`, `status`, `expires_at` | TTL-bound stock locks (`RESERVED` / `CONFIRMED` / `RELEASED` / `EXPIRED`) |
| `inventory` | `stores` | `id PK`, `name`, `lat`, `lng` | Dark-store coordinates for Haversine nearest-store fallback |
| `inventory` | `outbox_events` | `id UUID PK`, `aggregate_key`, `event_type`, `payload JSONB`, `published_at` | Transactional outbox polled with `FOR UPDATE SKIP LOCKED` |
| `checkout` | `orders` | `id UUID PK`, `idempotency_key UNIQUE`, `reservation_id UNIQUE`, `status` | Idempotent saga state (`PENDING` / `CONFIRMED` / `CANCELLED`) |
| `checkout` | `payment_webhooks` | `event_id PK`, `order_id`, `status`, `received_at` | Deduplicates retried HMAC-signed payment webhooks |
| `checkout` | `outbox_events` | `id UUID PK`, `aggregate_key`, `event_type`, `payload JSONB`, `published_at` | Publishes `order.events` to Redpanda without dual writes |
| `catalog` | `store_products` | `(store_id, product_id) PK`, `available_stock`, `is_flash`, `updated_at` | CQRS read projection backed by Redis cache-aside |
| `catalog` | `sales_velocity` | `id PK`, `store_id`, `product_id`, `qty_sold`, `recorded_at` | Powers `/api/catalog/restock-suggestions` |
| `catalog` | `processed_events` | `event_id PK`, `processed_at` | Idempotent consumer guard for `inventory.events` |
| `notifications` | `notifications` | `id UUID PK`, `order_id`, `event_type`, `payload JSONB`, `created_at` | Persisted customer order notifications |
| `notifications` | `dlq_messages` | `id UUID PK`, `topic`, `payload JSONB`, `error`, `replayed_at` | Persists `order.events.dlt` poison pills for admin replay |
| `notifications` | `processed_events` | `event_id PK`, `processed_at` | Idempotent consumer guard for `order.events` |