import { UserManager } from "@repo/engine-package";
import type { RampUserResponse } from "@repo/types";


const userManager = UserManager.create();



export function rampUser({
  userId,
  credit,
}: {
  userId: string;
  credit: bigint;
}): RampUserResponse {
  const response = userManager.rampUser(userId, credit*100_000_000n);
  return { ...response };
}