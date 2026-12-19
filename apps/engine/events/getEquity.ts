import { UserManager } from "@repo/engine-package";
import type { GetEquityResponse } from "@repo/types";


const userManager = UserManager.create();


export function getEquity(userId: string):GetEquityResponse {
  const response = userManager.getUserEquity(userId);
  return { ...response };
}
