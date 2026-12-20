/** "Play a crash": prices ease from 0 to −15% in about 5 seconds, in the slider's 0.5% steps (DESIGN.md, Motion). */
import { describe, expect, it } from 'bun:test';

import { CRASH_DURATION_MS, CRASH_TARGET_BPS, playbackMove } from './playback';

describe('playbackMove', () => {
  it('should start at no move', () => {
    expect(playbackMove(0)).toBe(0);
  });

  it('should end at the crash target and stay there', () => {
    expect(playbackMove(CRASH_DURATION_MS)).toBe(CRASH_TARGET_BPS);
    expect(playbackMove(CRASH_DURATION_MS * 2)).toBe(CRASH_TARGET_BPS);
  });

  it('should be half way at half time, since the ease is symmetric', () => {
    // smoothstep(0.5) = 0.5² × (3 − 1) = 0.5, so −1,500 × 0.5 = −750 bps.
    expect(playbackMove(CRASH_DURATION_MS / 2)).toBe(-750);
  });

  it('should move in 0.5% steps', () => {
    // At a quarter: smoothstep(0.25) = 0.0625 × 2.5 = 0.15625, × −1,500 = −234.375 → nearest 50 bps step: −250.
    expect(playbackMove(CRASH_DURATION_MS / 4)).toBe(-250);
  });

  it('should treat a time before the start as the start', () => {
    expect(playbackMove(-100)).toBe(0);
  });
});
