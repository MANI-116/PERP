"use client";

import { createContext, useState } from "react";

export type UserInfo = { name: string; isLoggedIn: boolean; userId: string };

/** The signed-out state, used as the default and after logging out. */
export const LOGGED_OUT_USER: UserInfo = { name: "Amigo", isLoggedIn: false, userId: "0" };

const defaultUser = LOGGED_OUT_USER;

export const UserContext = createContext<{
  user: UserInfo;
  setUser: (user: UserInfo) => void;
}>({ user: defaultUser, setUser: () => {} });

export function Provider({
  children,
  initialUser,
}: React.PropsWithChildren<{ initialUser?: UserInfo }>) {
  const [user, setUser] = useState<UserInfo>(initialUser ?? defaultUser);

  return (
    <UserContext.Provider value={{ user, setUser }}>
      {children}
    </UserContext.Provider>
  );
}
