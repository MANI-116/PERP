import { UserManager, User } from "@repo/engine-package";
import type { CreateUserResponse } from "@repo/types";


const userManager = UserManager.create();


export function createUser(userId: string): CreateUserResponse {
  console.log('creating the user in the engine-', userId);
  const user = new User(userId);
  const response = userManager.addUser(user);
  return { ...response, userId };
}