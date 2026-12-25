// # Local run (requires k6 installed: winget install Grafana.k6)
// k6 run load-tests/flash-sale.js
//
// # Against your live VPS deployment with higher stock
// k6 run -e BASE_URL=http://<YOUR_VPS_IP>:8080 -e STOCK=500 -e USERS=1000 load-tests/flash-sale.js


import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Rate } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8080';
const STORE_ID = __ENV.STORE_ID || 'store-1';
const PRODUCT_ID = __ENV.PRODUCT_ID || 'flash-prod-1';
const INITIAL_STOCK = parseInt(__ENV.STOCK || '100', 10);
const USER_COUNT = parseInt(__ENV.USERS || '300', 10);

const reserveSuccess = new Counter('reserve_success');
const reserveSoldOut = new Counter('reserve_sold_out');
const reserveRateLimited = new Counter('reserve_rate_limited');
const checkoutSuccess = new Counter('checkout_success');
const unexpectedErrorRate = new Rate('unexpected_error_rate');

export const options = {
    scenarios: {
        flash_spike: {
            executor: 'ramping-vus',
            startVUs: 0,
            stages: [
                { duration: '5s', target: 100 },   // Ramp up
                { duration: '15s', target: 250 },  // Festival spike
                { duration: '5s', target: 0 },     // Cool down
            ],
        },
    },
    thresholds: {
        http_req_duration: ['p(95)<500'],
        unexpected_error_rate: ['rate<0.01'],
        // Hard zero-oversell assertion: total successful reservations must never exceed INITIAL_STOCK
        reserve_success: [`count<=${INITIAL_STOCK}`],
    },
};

export function setup() {
    const payload = JSON.stringify({
        store_id: STORE_ID,
        product_id: PRODUCT_ID,
        stock: INITIAL_STOCK,
        users: USER_COUNT,
    });

    const res = http.post(`${BASE_URL}/api/eval/setup`, payload, {
        headers: { 'Content-Type': 'application/json' },
    });

    if (res.status !== 200) {
        throw new Error(`Eval setup failed: ${res.status} ${res.body}`);
    }

    const body = res.json();
    return { users: body.users };
}

export default function (data) {
    const user = data.users[(__VU + __ITER) % data.users.length];
    const authHeaders = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.token}`,
    };

    // 20% of traffic reads the CQRS catalog to verify it stays fast under write spikes
    if (__ITER % 5 === 0) {
        const catRes = http.get(`${BASE_URL}/api/stores/${STORE_ID}/products`, {
            tags: { endpoint: 'catalog' },
        });
        const ok = check(catRes, { 'catalog 200': (r) => r.status === 200 });
        unexpectedErrorRate.add(!ok);
    }

    // Hammer POST /api/cart/reserve on the same store & product
    const resPayload = JSON.stringify({
        store_id: STORE_ID,
        product_id: PRODUCT_ID,
        qty: 1,
    });

    const res = http.post(`${BASE_URL}/api/cart/reserve`, resPayload, {
        headers: authHeaders,
        tags: { endpoint: 'reserve' },
    });

    if (res.status === 200) {
        reserveSuccess.add(1);
        unexpectedErrorRate.add(false);

        const reservationId = res.json('reservation_id');
        const idemKey = `k6-${__VU}-${__ITER}-${reservationId}`;

        const chkRes = http.post(
            `${BASE_URL}/api/checkout`,
            JSON.stringify({ reservation_id: reservationId }),
            {
                headers: { ...authHeaders, 'Idempotency-Key': idemKey },
                tags: { endpoint: 'checkout' },
            }
        );

        const chkOk = check(chkRes, { 'checkout 200': (r) => r.status === 200 });
        if (chkOk) {
            checkoutSuccess.add(1);
        }
        unexpectedErrorRate.add(!chkOk);
    } else if (res.status === 409) {
        reserveSoldOut.add(1);
        unexpectedErrorRate.add(false);
    } else if (res.status === 429) {
        reserveRateLimited.add(1);
        const hasRetryAfter = check(res, {
            '429 has Retry-After': (r) => Boolean(r.headers['Retry-After'] || r.headers['retry-after']),
        });
        unexpectedErrorRate.add(!hasRetryAfter);
    } else {
        unexpectedErrorRate.add(true);
    }

    sleep(0.05);
}

export function handleSummary(data) {
    const reserved = data.metrics.reserve_success?.values?.count || 0;
    const soldOut = data.metrics.reserve_sold_out?.values?.count || 0;
    const rateLimited = data.metrics.reserve_rate_limited?.values?.count || 0;
    const checkouts = data.metrics.checkout_success?.values?.count || 0;
    const rps = (data.metrics.http_reqs?.values?.rate || 0).toFixed(2);
    const p95 = (data.metrics.http_req_duration?.values?.['p(95)'] || 0).toFixed(2);
    const errRate = ((data.metrics.unexpected_error_rate?.values?.rate || 0) * 100).toFixed(3);
    const oversellCount = Math.max(0, reserved - INITIAL_STOCK);

    const report = `
==================================================
        BLINKUT FLASH SALE - k6 LOAD REPORT
==================================================
  Target URL       : ${BASE_URL}
  Initial Stock    : ${INITIAL_STOCK}
  Requests / sec   : ${rps} RPS
  p95 Latency      : ${p95} ms
  Unexpected Error : ${errRate}%
--------------------------------------------------
  200 Reserved     : ${reserved}
  200 Checked Out  : ${checkouts}
  409 Sold Out     : ${soldOut}
  429 Shed Load    : ${rateLimited}
--------------------------------------------------
  OVERSELL COUNT   : ${oversellCount} ${oversellCount === 0 ? '(PASS)' : '(FAIL)'}
==================================================
`;

    return {
        stdout: report,
        'load-tests/summary.json': JSON.stringify(
            {
                rps: Number(rps),
                p95_ms: Number(p95),
                unexpected_error_rate_pct: Number(errRate),
                initial_stock: INITIAL_STOCK,
                reserved,
                checkouts,
                sold_out_409: soldOut,
                rate_limited_429: rateLimited,
                oversell_count: oversellCount,
            },
            null,
            2
        ),
    };
}