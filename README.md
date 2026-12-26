# Blinkut Flash Sale — Zero-Oversell Distributed Backend

High-concurrency flash-sale backend engineered for **500 dark stores** and festival traffic spikes. Guarantees **0 oversells** under heavy contention, sub-second CQRS catalog sync, idempotent checkout sagas with automatic compensation, Redis Lua spike protection, and a Gemini-powered AI Ops copilot backed by Prometheus and Loki.

---

## Architecture Overview

All traffic enters via **Nginx** (injects `X-Correlation-Id`, enforces keepalive pooling) and routes to **5 Java 21 / Spring Boot 4.1.3** microservices running on **Virtual Threads**, backed by **PostgreSQL 16** (isolated schemas), **Redis 7**, and **Redpanda** (Kafka-compatible event backbone).

| Service | Port | Responsibility | Storage / Messaging |
|---|---|---|---|
| **`catalog-service`** | `8081` | **CQRS Read Model (M4/M5):** Serves `GET /api/stores/:storeId/products` from Redis cache-aside (Postgres fallback). Stays up even if inventory degrades. Supports offset-0 replay and sales-velocity restock suggestions. | Redis + Postgres (`catalog`) + Redpanda consumer |
| **`inventory-service`** | `8082` | **Source of Truth (M2/M5):** Atomic conditional SQL `UPDATE` (`available >= qty`) + `CHECK (available >= 0)` for zero oversell. Redis Lua token-bucket rate limiter & flash waiting room (`429` + `Retry-After`). TTL expiry sweeper, transactional outbox, `/api/eval/setup`, and Haversine nearest-store fallback. | Redis + Postgres (`inventory`) + Redpanda outbox |
| **`checkout-service`** | `8083` | **Saga Orchestrator (M3):** `Reserve → Mock Payment (delayed, signed, flaky) → Confirm`, with automatic compensation (`Release`) on failure or timeout. Enforces `Idempotency-Key` and `HMAC-SHA256` webhook verification (`whsec_aiopen_r2_test`). | Postgres (`checkout`) + Redpanda outbox |
| **`notification-worker`** | `8084` | **Async Consumer & DLQ (M4/G2):** Idempotent `order.events` consumer (`processed_events` guard). `@RetryableTopic` routes poison pills to `order.events.dlt` with DB persistence and admin replay. | Postgres (`notifications`) + Redpanda consumer |
| **`ai-ops-service`** | `8085` | **AI Ops Copilot & MCP Server (M7):** Exposes `POST /api/ops/ask` (Gemini 2.5 Flash) and JSON-RPC 2.0 `/mcp` (`query_prometheus`, `query_loki`, `get_red_metrics`) to diagnose error spikes from live telemetry. | Stateless (Prometheus + Loki) |

---

## API & Event Contracts (M1)

- **OpenAPI 3.0 Spec:** [`docs/openapi.yaml`](docs/openapi.yaml)
- **AsyncAPI 2.6 Event Schemas:** [`docs/asyncapi.yaml`](docs/asyncapi.yaml)
- **Helm Chart (Bonus):** [`infra/helm/blinkut/`](infra/helm/blinkut/)

### Core Endpoints & Grader Hooks
| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/eval/setup` | Seeds stock & returns `{ "users": [{"id", "token"}] }` (gated by `EVAL_ENABLED=true`) |
| `GET` | `/api/stores/:storeId/products` | Cached CQRS catalog read model |
| `POST` | `/api/cart/reserve` | Atomic reservation (`200`, `409` sold out, `429` + `Retry-After` load shed; optional `allow_fallback: true`) |
| `POST` | `/api/checkout` | Idempotent checkout saga (`Idempotency-Key` required) |
| `POST` | `/api/payments/webhook` | HMAC-SHA256 signed webhook (`X-Signature: t=<unix>,v1=<hex>`) |
| `GET` | `/api/orders/:id` | Order status (`PENDING`, `CONFIRMED`, `CANCELLED`) |
| `POST` | `/api/catalog/admin/replay` | Rebuilds CQRS read model from Redpanda offset `0` |
| `GET` | `/api/catalog/restock-suggestions` | **Bonus:** Sales-velocity restock recommendations |
| `GET/POST` | `/api/admin/dlq` & `/replay` | **G2:** Inspect and replay dead-lettered `order.events.dlt` messages |
| `POST` | `/api/ops/ask` & `/mcp` | **M7:** Gemini 2.5 Flash AI Ops copilot & MCP server |

---

## Load Test Evidence (M6)

Executed with [`load-tests/flash-sale.js`](load-tests/flash-sale.js) ramping to **250 concurrent virtual users** hammering a single hot product (`stock=100`, `users=300`):

| Metric | Result | Target / Status |
|---|---|---|
| **Throughput** | **681.46 RPS** | Sustained under single-node contention |
| **p95 Latency** | **340.56 ms** | `< 500 ms` (**PASS**) |
| **Unexpected Error Rate** | **0.000%** | `< 1%` (**PASS**) |
| **200 Reserved / Checked Out** | **100 / 100** | Exact stock match |
| **409 Sold Out** | **4,969** | Clean contention rejection |
| **429 Shed Load (`Retry-After`)** | **9,081** | Redis Lua rate limiter & waiting room |
| **Oversell Count** | **0** | `== 0` (**PASS**) |

![k6 Load Report](docs/images/k6-load-report.png)

## Chaos Test Evidence (G1)

Executed via [`load-tests/chaos-kill-consumer.ps1`](load-tests/chaos-kill-consumer.ps1): **3/3** orders reached `CONFIRMED` while `notification-worker` was killed mid-flow, and **3/3** notifications recovered on Attempt 1 after restart.

![Chaos Test Result](docs/images/chaos-test-result.png)
---

## Requirements Coverage

- **M1–M2:** OpenAPI + AsyncAPI docs, JWT auth, atomic zero-oversell inventory with TTL expiry sweeper.
- **M3:** Idempotent checkout saga (`Idempotency-Key` + `payment_webhooks` dedupe), HMAC-SHA256 webhook verification, timeout & failure compensation.
- **M4:** Transactional outbox (`FOR UPDATE SKIP LOCKED`), per-product partitioning (`store_id:product_id`), idempotent consumers, offset-0 replay.
- **M5:** Redis Lua token-bucket rate limiter, flash-sale waiting room (`429` + `Retry-After`), decoupled CQRS cache-aside.
- **M6:** Reproducible k6 script with hard `reserve_success <= STOCK` threshold.
- **M7:** `X-Correlation-Id` MDC propagation, Logstash JSON logs shipped via Promtail to Loki, Prometheus RED metrics, pre-provisioned Grafana dashboard (`/d/blinkut-red-ops`), and Gemini 2.5 Flash AI Ops copilot + MCP server.
- **G1 / G2 / Bonus:** Chaos recovery test, `@RetryableTopic` DLQ + replay tool, Haversine nearest-store fallback, sales-velocity restock API, and Helm chart.

---

## Quickstart (Full Stack via Docker Compose)

```bash
# 1. Configure environment
cp .env.example .env   # Set GEMINI_API_KEY, EVAL_ENABLED=true, PAYMENT_WEBHOOK_SECRET=whsec_aiopen_r2_test

# 2. Build & start all 5 services + Postgres, Redis, Redpanda, Nginx, Prometheus, Loki, Promtail, Grafana
docker compose -f docker-compose.prod.yml up -d --build

# 3. Run unit tests
mvn test

# 4. Run k6 load test
k6 run -e BASE_URL=http://localhost:8080 -e STOCK=100 -e USERS=300 load-tests/flash-sale.js

# 5. Open Grafana RED Dashboard
# http://localhost:3000/d/blinkut-red-ops