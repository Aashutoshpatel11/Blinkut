# Blinkut Flash Sale — Zero-Oversell Distributed Backend

High-concurrency flash-sale backend engineered for **500 dark stores** and festival traffic spikes. Guarantees **0 oversells** under heavy contention, sub-second CQRS catalog sync, idempotent checkout sagas with automatic compensation, Redis Lua spike protection, and a Gemini 2.5 Flash AI Ops copilot backed by Prometheus and Loki.

For deep-dive design decisions, consistency guarantees, and 10x scaling analysis, see [`ARCHITECTURE.md`](ARCHITECTURE.md).

---

## Services & Tech Stack

**Java 21 (Virtual Threads) · Spring Boot 4.1.3 · PostgreSQL 16 · Redis 7 · Redpanda · Nginx · Prometheus · Loki · Promtail · Grafana · Gemini 2.5 Flash**

| Service | Port | Responsibility | Storage / Messaging |
|---|---|---|---|
| **`catalog-service`** | `8081` | **CQRS Read Model (M4/M5):** Serves `GET /api/stores/:storeId/products` via Redis cache-aside (Postgres fallback). Decoupled from inventory. Supports offset-0 replay and sales-velocity restock suggestions. | Redis + Postgres (`catalog`) + Redpanda consumer |
| **`inventory-service`** | `8082` | **Source of Truth (M2/M5):** Atomic conditional SQL `UPDATE` (`available >= qty`) + `CHECK (available >= 0)` for zero oversell. Redis Lua token-bucket rate limiter & flash waiting room (`429` + `Retry-After`). TTL expiry sweeper, transactional outbox, `/api/eval/setup`, and Haversine nearest-store fallback. | Redis + Postgres (`inventory`) + Redpanda outbox |
| **`checkout-service`** | `8083` | **Saga Orchestrator (M3):** `Reserve → Mock Payment (delayed, signed, flaky) → Confirm`, with automatic compensation (`Release`) on failure or timeout. Enforces `Idempotency-Key` and `HMAC-SHA256` webhook verification (`whsec_aiopen_r2_test`). | Postgres (`checkout`) + Redpanda outbox |
| **`notification-worker`** | `8084` | **Async Consumer & DLQ (M4/G2):** Idempotent `order.events` consumer (`processed_events` guard). `@RetryableTopic` routes poison pills to `order.events.dlt` with DB persistence and admin replay. | Postgres (`notifications`) + Redpanda consumer |
| **`ai-ops-service`** | `8085` | **AI Ops Copilot & MCP Server (M7):** Exposes `POST /api/ops/ask` (Gemini 2.5 Flash) and JSON-RPC 2.0 `/mcp` (`query_prometheus`, `query_loki`, `get_red_metrics`) to diagnose error spikes from live telemetry. | Stateless (Prometheus + Loki) |

---

## API & Event Contracts (M1)

- **OpenAPI 3.0 Spec:** [`docs/openapi.yaml`](docs/openapi.yaml)
- **AsyncAPI 2.6 Event Schemas:** [`docs/asyncapi.yaml`](docs/asyncapi.yaml)
- **Helm Chart (Bonus):** [`infra/helm/blinkut/`](infra/helm/blinkut/)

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

Executed with [`load-tests/flash-sale.js`](load-tests/flash-sale.js) ramping to **250 concurrent virtual users** hammering a single hot product (`stock=100`, `users=300`) while simultaneously reading the CQRS catalog:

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

---

## Chaos Test Evidence (G1)

Executed via [`load-tests/chaos-kill-consumer.ps1`](load-tests/chaos-kill-consumer.ps1):
1. Seeded 5 units and **killed `notification-worker` mid-flow**.
2. Placed 3 concurrent orders while the consumer was down — **3/3 orders reached `CONFIRMED`** without interruption.
3. Restarted `notification-worker` — consumer resumed from its committed Redpanda offset and **recovered 3/3 `ORDER_CONFIRMED` notifications** on Attempt 1 with zero duplicates.

![Chaos Test Result](docs/images/chaos-test-result.png)

---

## Quickstart

```bash
# 1. Configure environment
cat << 'EOF' > .env
DB_PASSWORD=blinkut_dev_password
JWT_SECRET=blinkut-super-secret-jwt-key-32-chars-minimum!!
PAYMENT_WEBHOOK_SECRET=whsec_aiopen_r2_test
EVAL_ENABLED=true
GEMINI_API_KEY=your-gemini-api-key
EOF

# 2. Build & start all 5 services + Postgres, Redis, Redpanda, Nginx, Prometheus, Loki, Promtail, Grafana
docker compose -f docker-compose.prod.yml up -d --build

# 3. Run unit tests
mvn test

# 4. Run k6 load test
k6 run -e BASE_URL=http://localhost:8080 -e STOCK=100 -e USERS=300 load-tests/flash-sale.js

# 5. Open Grafana RED Dashboard
# http://localhost:3000/d/blinkut-red-ops

```

---

## Test Logins & Demo Access

Blinkut uses signed JWTs (`Authorization: Bearer <token>`) for `/api/cart/reserve` and `/api/checkout`. Because no static password database is required, test users are generated dynamically via the grader hook:

- **API:** `POST /api/eval/setup` with `{"store_id":"store-1","product_id":"prod-1","stock":10,"users":3}` returns `{ "users": [{ "id": "eval-user-1", "token": "<jwt>" }, ...] }`.
- **Frontend UI:** Click **Demo Setup** in the top navigation bar to seed stock and switch between generated customer sessions (`eval-user-1`, `eval-user-2`, etc.) in one click.
- **Grafana:** Anonymous **Viewer** mode is enabled at `/d/blinkut-red-ops` (no login required).

---

## Feature Status

| Area | Requirement | Status |
|---|---|---|
| **M1** | OpenAPI (`docs/openapi.yaml`), AsyncAPI (`docs/asyncapi.yaml`), JWT auth | Complete |
| **M2** | Atomic zero-oversell inventory + TTL expiry sweeper | Complete |
| **M3** | Idempotent checkout saga, HMAC-SHA256 webhook, compensation | Complete |
| **M4** | Transactional outbox, per-product ordering, idempotent consumers, offset-0 replay | Complete |
| **M5** | Redis Lua rate limiter, flash waiting room (`429` + `Retry-After`), CQRS cache | Complete |
| **M6** | k6 load test (`681.46 RPS`, `340.56 ms p95`, `0%` errors, `0` oversell) | Complete |
| **M7** | Correlation IDs, Promtail/Loki JSON logs, Prometheus RED, Grafana dashboard, Gemini 2.5 Flash AI Ops & MCP | Complete |
| **G1 / G2** | Chaos consumer-kill recovery test & `@RetryableTopic` DLQ with replay API | Complete |
| **Bonus** | Haversine nearest-store fallback, sales-velocity restock API, Helm chart | Complete |

---

## AI Usage Log

- **Architecture & Scaffolding:** Used Gemini to draft boilerplate for Spring Boot 4.1 modules, Flyway migrations, Redis Lua scripts, and the Next.js App Router storefront.
- **Observability & Testing:** Used Gemini to generate the Promtail/Loki config, Grafana RED dashboard JSON, k6 load-test script, and PowerShell chaos-test harness.
- **Verification:** All concurrency guarantees, SQL constraints, HMAC signature checks, k6 benchmarks, chaos recovery runs, and Docker Compose builds were executed and verified locally and on AWS EC2.