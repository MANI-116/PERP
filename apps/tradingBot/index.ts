/**
 * Demo trading bot. A normal API client: it signs in as two test accounts and uses only the public HTTP API,
 * so it exercises the same path a person does.
 *   two makers: one keeps bids, one keeps asks, around a drifting reference price. They are separate
 *   accounts because the engine trims an order that would flip a position, so one account that ends up
 *   short could not keep its bids up.
 *   taker: now and then sends a small market order, so trades print and candles move.
 * Run: bun run dev:bot   (BOT_API, BOT_MARKETS, BOT_CYCLE_MS override the defaults)
 */
import { ladder, walk, qtyFor } from './quotes';

const API = process.env.BOT_API ?? 'http://localhost:3001';
const SYMBOLS = (process.env.BOT_MARKETS ?? 'BTCUSDT,ETHUSDT').split(',');
const CYCLE_MS = Number(process.env.BOT_CYCLE_MS ?? 5000);
const LEVELS = 4;
const LEVERAGE = '5';
/** Minutes to run before cancelling the quotes and exiting. 0 = until stopped. On Fly, set it so the bot cannot keep the machine awake forever. */
const MAX_MINUTES = Number(process.env.BOT_MAX_MINUTES ?? 0);
const STARTED = Date.now();

/** On a cold start the bot can come up before the engine; wait for it instead of crashing. */
async function waitForEngine() {
  for (let i = 0; i < 90; i++) {
    try { if ((await fetch(`${API}/health/engine`)).ok) return; } catch {}
    await Bun.sleep(2000);
  }
  throw new Error('engine did not wake up');
}
await waitForEngine();

type Market = { id: string; symbol: string; markPrice: string; scale: string };
type Session = { cookie: string; userId: string };
type Resting = { orderId: string; marketId: string };

async function signIn(): Promise<Session> {
  const res = await fetch(`${API}/signin/demo`, { method: 'POST' });
  if (!res.ok) throw new Error(`demo sign-in failed: ${res.status}`);
  const cookie = (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  const body = (await res.json()) as { userId: string };
  return { cookie, userId: body.userId };
}

async function call(s: Session, method: string, path: string, body?: unknown) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', cookie: s.cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  try { return JSON.parse(text) as Record<string, any>; } catch { return { error: text }; }
}

async function markets(): Promise<Market[]> {
  const res = await fetch(`${API}/markets`);
  const all = ((await res.json()) as { markets: Market[] }).markets;
  return all.filter((m) => SYMBOLS.includes(m.symbol));
}

// Sessions last a day, so reuse them across restarts (demo sign-in is rate limited to a few a minute).
const CACHE = `${import.meta.dir}/.sessions.json`;
let cached: Session[] = [];
try { cached = await Bun.file(CACHE).json(); } catch {}
const sessions: Session[] = [];
for (let i = 0; i < 3; i++) {
  const c = cached[i];
  const ok = c ? (await fetch(`${API}/equity/available`, { headers: { cookie: c.cookie } })).ok : false;
  sessions.push(ok ? c! : await signIn());
}
await Bun.write(CACHE, JSON.stringify(sessions));
const [bidder, asker, taker] = sessions as [Session, Session, Session];
console.log(`[bot] signed in as three test accounts; markets: ${SYMBOLS.join(', ')}; cycle ${CYCLE_MS}ms`);

const ref = new Map<string, number>();
const resting: (Resting & { s: Session })[] = [];

async function requote(m: Market, mark: number) {
  // Cancel last cycle's quotes for this market, then place a fresh ladder.
  for (const r of resting.filter((x) => x.marketId === m.id)) {
    await call(r.s, 'DELETE', '/order', { orderId: r.orderId, marketId: m.id });
    resting.splice(resting.indexOf(r), 1);
  }
  const price = ref.get(m.id) ?? mark;
  const l = ladder({ ref: price, levels: LEVELS, halfSpreadBps: 6, stepBps: 6, notionalUsd: 400 });
  for (const [side, quotes, s] of [['LONG', l.bids, bidder], ['SHORT', l.asks, asker]] as const) {
    for (const q of quotes) {
      const r = await call(s, 'POST', '/order', {
        type: 'LIMIT', marketId: m.id, side, leverage: LEVERAGE, qty: q.qty, price: String(q.price),
      });
      if (r.orderId && r.state !== 'REJECTED') resting.push({ orderId: r.orderId, marketId: m.id, s });
      else console.log(`[bot] ${m.symbol} ${side} ${q.qty}@${q.price} refused:`, r.message ?? r.error ?? r.event);
    }
  }
}

async function nibble(m: Market, mark: number) {
  if (Math.random() > 0.5) return;
  const side = Math.random() < 0.5 ? 'LONG' : 'SHORT';
  const r = await call(taker, 'POST', '/order', {
    type: 'MARKET', marketId: m.id, side, leverage: LEVERAGE, qty: qtyFor(40 + Math.random() * 120, mark), price: '0',
  });
  console.log(`[bot] ${m.symbol} market ${side}:`, r.event ?? r.message ?? r.error);
}

/** Fills slowly use up a maker's test USDC, so top each maker up now and then (whole USD). */
async function topUp() {
  for (const s of [bidder, asker, taker]) await call(s, 'POST', '/onramp', { credit: '25000' });
}

let stop = false;
let cycle = 0;
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stop = true; });

while (!stop) {
  if (MAX_MINUTES > 0 && Date.now() - STARTED > MAX_MINUTES * 60_000) { console.log('[bot] time limit reached'); break; }
  try {
    if (cycle++ % 120 === 119) await topUp();
    for (const m of await markets()) {
      // markPrice is stored at the market scale (1e6), not the engine's 1e8.
      const mark = Number(m.markPrice) / Number(m.scale);
      ref.set(m.id, walk(ref.get(m.id) ?? mark, mark, 0.02, Math.random));
      await requote(m, mark);
      await nibble(m, ref.get(m.id)!);
    }
  } catch (e) {
    console.log('[bot] cycle failed, retrying:', (e as Error).message);
  }
  await Bun.sleep(CYCLE_MS);
}
// Leave the book clean on exit.
for (const r of resting) await call(r.s, 'DELETE', '/order', { orderId: r.orderId, marketId: r.marketId });
console.log('[bot] stopped, quotes cancelled');
