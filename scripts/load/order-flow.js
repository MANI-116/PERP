// k6 load test: each virtual user is one seeded account placing, cancelling and reading.
//   bun scripts/load/seed-users.ts 200
//   k6 run -e MARKET=BTCUSDT scripts/load/order-flow.js
// Orders rest far from the market (bids 5-20% below the mark, asks 5-20% above), so users never fill each
// other and the test measures the order path, not the matching of one hot price. Add -e FILLS=1 to also
// send small market orders (needs resting liquidity, e.g. the trading bot).
import http from 'k6/http';
import { check, sleep } from 'k6';
import { SharedArray } from 'k6/data';
import { Trend, Counter } from 'k6/metrics';

const API = __ENV.API || 'http://localhost:3001';
const SYMBOL = __ENV.MARKET || 'BTCUSDT';
const FILLS = __ENV.FILLS === '1';
const users = new SharedArray('users', () => JSON.parse(open('./users.json')));

const orderMs = new Trend('order_ms', true);
const refused = new Counter('orders_refused');

export const options = {
  scenarios: {
    ramp: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '30s', target: 10 },
        { duration: '1m', target: Math.min(100, users.length) },
        { duration: '2m', target: Math.min(100, users.length) },
        { duration: '30s', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    order_ms: ['p(95)<500', 'p(99)<1000'],
    orders_refused: ['count<50'],
  },
};

export function setup() {
  http.get(`${API}/health/engine`); // warm up
  const res = http.get(`${API}/markets`);
  const m = res.json('markets').find((x) => x.symbol === SYMBOL);
  if (!m) throw new Error(`market ${SYMBOL} not found`);
  return { id: m.id, mark: Number(m.markPrice) / Number(m.scale) };
}

const rand = (a, b) => a + Math.random() * (b - a);

export default function (market) {
  const u = users[(__VU - 1) % users.length];
  const params = { headers: { 'content-type': 'application/json', cookie: `Authorization=${u.token}` } };
  const mine = (globalThis.__mine = globalThis.__mine || []); // this VU's resting order ids

  const roll = Math.random();
  if (roll < 0.55 || mine.length === 0) {
    const bid = Math.random() < 0.5;
    const price = Math.floor(market.mark * (bid ? 1 - rand(0.05, 0.2) : 1 + rand(0.05, 0.2)));
    const body = JSON.stringify({
      type: 'LIMIT', marketId: market.id, side: bid ? 'LONG' : 'SHORT', leverage: '5',
      qty: (rand(100, 400) / price).toFixed(6), price: String(price),
    });
    const res = http.post(`${API}/order`, body, params);
    orderMs.add(res.timings.duration);
    const j = res.json();
    if (j && j.orderId && j.state !== 'REJECTED') mine.push(j.orderId);
    else refused.add(1);
    check(res, { 'order 200': (r) => r.status === 200 });
  } else if (roll < 0.8) {
    const orderId = mine.shift();
    const res = http.del(`${API}/order`, JSON.stringify({ orderId, marketId: market.id }), params);
    orderMs.add(res.timings.duration);
    check(res, { 'cancel 200': (r) => r.status === 200 });
  } else if (roll < 0.9) {
    check(http.get(`${API}/depth/${market.id}`, params), { 'depth 200': (r) => r.status === 200 });
  } else if (roll < 0.97) {
    check(http.get(`${API}/equity/available`, params), { 'equity 200': (r) => r.status === 200 });
  } else if (FILLS) {
    const res = http.post(`${API}/order`, JSON.stringify({
      type: 'MARKET', marketId: market.id, side: Math.random() < 0.5 ? 'LONG' : 'SHORT', leverage: '5',
      qty: (rand(20, 60) / market.mark).toFixed(6), price: '0',
    }), params);
    orderMs.add(res.timings.duration);
  }
  sleep(rand(0.2, 1));
}
