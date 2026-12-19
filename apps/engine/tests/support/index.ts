/**
 * Engine test support: re-exports the shared unit helpers, builders and PRNG
 * from @repo/domain/testing, and adapts the plain builder data to engine classes.
 */
import { Position } from "@repo/engine-package";
import type { PositionData } from "@repo/domain/testing";

export * from "@repo/domain/testing";

/** Build an engine Position from builder data. */
export function toEnginePosition(data: PositionData, userId = "user-1"): Position {
  return new Position(userId, data.qty, data.entry, data.side, data.mmr, data.markPrice, data.initialMargin);
}
