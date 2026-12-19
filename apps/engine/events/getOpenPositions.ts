import { UserManager } from "@repo/engine-package";



const userManager = UserManager.create();

export function getOpenPositions(userId: string) {
  const response = userManager.getPositions(userId);
  return response;
}