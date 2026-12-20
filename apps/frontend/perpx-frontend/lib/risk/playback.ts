/** The "Play a crash" curve: from 0 to −15% with an ease-in-out, in the slider's 0.5% (50 bps) steps. */
export const CRASH_TARGET_BPS = -1_500;
export const CRASH_DURATION_MS = 5_200;
export const MOVE_STEP_BPS = 50;

/** The move, in basis points, `elapsedMs` after the crash starts. */
export function playbackMove(elapsedMs: number, durationMs = CRASH_DURATION_MS, targetBps = CRASH_TARGET_BPS): number {
  const k = Math.min(1, Math.max(0, elapsedMs / durationMs));
  const eased = k * k * (3 - 2 * k);
  const stepped = Math.round((targetBps * eased) / MOVE_STEP_BPS) * MOVE_STEP_BPS;
  return stepped === 0 ? 0 : stepped;
}
