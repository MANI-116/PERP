/**
 * The Waking screen as a pure state machine. It moves only on real probe results and on the clock passed
 * in; there are no timers here, so tests are deterministic and the screen never runs on a fixed script.
 */

export type ServiceId = 'prices' | 'engine' | 'account';

/** The three candles, in screen order, and what each one stands for. */
export const SERVICES: readonly { id: ServiceId; label: string }[] = [
  // The WebSocket server's feed of engine events is connected and a price exists (GET /ws/health).
  { id: 'prices', label: 'Prices' },
  // The matching engine answered a PING over the Redis stream (GET /api/health/engine).
  { id: 'engine', label: 'Engine' },
  // The database behind accounts answered (GET /api/health/account).
  { id: 'account', label: 'Account' },
];

export const PROBE_INTERVAL_MS = 2_000;
/** Each request's own timeout. The endpoints answer within 1.2 s, so this only fires on a dead connection. */
export const PROBE_TIMEOUT_MS = 1_500;
/** On opening the test account: if everything answers within this, skip the screen entirely. */
export const QUICK_CHECK_MS = 800;
export const SLOW_AFTER_MS = 60_000;
export const NOT_ANSWERING_AFTER_MS = 120_000;
export const MESSAGE_EVERY_MS = 6_000;
export const AUTO_CONTINUE_MS = 2_000;

/**
 * Expected cold start, in seconds, shown as "It takes about a minute to wake them".
 *
 * NOT MEASURED. Production is one Fly machine with auto_stop_machines = "suspend" (fly.toml). A resume from
 * suspend is usually seconds; a full start (after a deploy, or when Fly stops instead of suspending) boots
 * the VM, then supervisord starts six processes at once, the engine restores its last snapshot and replays
 * the stream after it, and each process opens its Redis and Postgres connections. 60 s is an estimate for
 * that worst case, the same figure as the design copy. To measure: suspend the machine, open the landing
 * page, and time from the first request to the first 200 from all three health endpoints in `fly logs`.
 */
export const COLD_START_ESTIMATE_S = 60;

/**
 * Rotating facts. Each one is true for this system as built:
 * - one engine consumer reads a single Redis stream (apps/engine/index.ts);
 * - restart = latest snapshot + replay of the stream after it (restoreSnapshot, replayFromCheckpoint);
 * - prices and candles come from fills on PerpX itself (candleAggregator reads engine fills);
 * - market orders are immediate-or-cancel with 5% price protection (docs/known-issues.md);
 * - the order card shows the liquidation price before the order is placed (Trade screen).
 */
export const WAKING_MESSAGES: readonly string[] = [
  'Every order goes through one Redis stream, so the engine handles them one at a time, in the order they came in.',
  'After a restart, the engine loads its last snapshot and replays every event since, so balances come back the same.',
  'Prices here come from trades on PerpX itself, so a quiet market can sit still for a while.',
  'A market order fills straight away or is cancelled, and never more than 5% away from the best price.',
  'Higher leverage moves your liquidation price closer. PerpX shows you that price before you trade.',
];

export type WakingPhase = 'waking' | 'slow' | 'not-answering' | 'ready';

export type WakingState = {
  /** When this wait (or the last Try again) started. */
  startedAt: number;
  awake: Record<ServiceId, boolean>;
  /** When the last service woke, or null while any is asleep. */
  readyAt: number | null;
};

export function initialWaking(now: number): WakingState {
  return { startedAt: now, awake: { prices: false, engine: false, account: false }, readyAt: null };
}

export function awakeCount(state: WakingState): number {
  return SERVICES.filter((service) => state.awake[service.id]).length;
}

export function sleepingServices(state: WakingState): ServiceId[] {
  return SERVICES.filter((service) => !state.awake[service.id]).map((service) => service.id);
}

/**
 * Record one probe result. A service that answered stays awake: this screen is about waking up, and Trade
 * shows its own errors if something falls over later.
 */
export function applyProbe(state: WakingState, service: ServiceId, ok: boolean, now: number): WakingState {
  if (!ok || state.awake[service]) return state;
  const awake = { ...state.awake, [service]: true };
  const allAwake = SERVICES.every((s) => awake[s.id]);
  return { ...state, awake, readyAt: allAwake ? (state.readyAt ?? now) : null };
}

/** Try again: restart the clock, keep what already woke. */
export function retryWaking(state: WakingState, now: number): WakingState {
  return { ...state, startedAt: now };
}

export function phaseOf(state: WakingState, now: number): WakingPhase {
  if (state.readyAt !== null) return 'ready';
  const waited = now - state.startedAt;
  if (waited >= NOT_ANSWERING_AFTER_MS) return 'not-answering';
  if (waited >= SLOW_AFTER_MS) return 'slow';
  return 'waking';
}

export function serviceStatus(
  state: WakingState,
  service: ServiceId,
  now: number,
  { poked = false }: { poked?: boolean } = {},
): 'Awake' | 'Sleeping' | 'Not answering' | 'Five more minutes' {
  if (state.awake[service]) return 'Awake';
  if (phaseOf(state, now) === 'not-answering') return 'Not answering';
  return poked ? 'Five more minutes' : 'Sleeping';
}

/** Share of the wait-time ease that may be used up: it keeps the line short of the end. */
const EASE_CEILING = 0.85;

/**
 * 0 to 1. Each awake service is worth a third. The rest eases forward with time on the cold-start scale,
 * but only ever covers 85% of what is left, so the line cannot reach the end until all three are awake.
 * It never moves backwards: waking a service always adds at least as much as the ease it replaces.
 */
export function progressOf(state: WakingState, now: number): number {
  if (state.readyAt !== null) return 1;
  const base = awakeCount(state) / SERVICES.length;
  const waited = Math.max(0, now - state.startedAt);
  const eased = EASE_CEILING * (1 - Math.exp(-waited / (COLD_START_ESTIMATE_S * 1_000)));
  return base + (1 - base) * eased;
}

export function messageIndex(state: WakingState, now: number): number {
  const steps = Math.floor(Math.max(0, now - state.startedAt) / MESSAGE_EVERY_MS);
  return steps % WAKING_MESSAGES.length;
}

export function shouldAutoContinue(state: WakingState, now: number): boolean {
  return state.readyAt !== null && now - state.readyAt >= AUTO_CONTINUE_MS;
}

/** "about a minute", "about 20 seconds", "about 3 minutes". */
export function estimateText(seconds: number): string {
  if (seconds >= 45 && seconds <= 90) return 'about a minute';
  if (seconds < 45) return `about ${Math.max(10, Math.round(seconds / 10) * 10)} seconds`;
  return `about ${Math.round(seconds / 60)} minutes`;
}

const COUNT_WORDS = ['None', 'One', 'Two', 'Three'];

function joinNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** The heading and the line under it for the current phase. `readyText` comes from the caller. */
export function wakingCopy(state: WakingState, now: number, readyText: string): { heading: string; sub: string } {
  switch (phaseOf(state, now)) {
    case 'ready':
      return { heading: 'Ready when you are', sub: readyText };
    case 'not-answering': {
      const asleep = sleepingServices(state);
      const names = asleep.map((id) => SERVICES.find((s) => s.id === id)!.label.toLowerCase());
      return {
        heading: `${COUNT_WORDS[asleep.length]} of them won\u2019t wake up`,
        sub: `The ${joinNames(names)} service${asleep.length > 1 ? 's' : ''} didn\u2019t answer. Trying again usually fixes it.`,
      };
    }
    case 'slow':
      return {
        heading: 'Almost there',
        sub: 'This is taking longer than usual. You don\u2019t need to refresh.',
      };
    default:
      return {
        heading: 'Waking up the exchange',
        sub: `The servers nap when nobody is here. It takes ${estimateText(COLD_START_ESTIMATE_S)} to wake them.`,
      };
  }
}
