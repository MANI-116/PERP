"use server";

import { cookies } from "next/headers";

/**
 * Sign out by expiring the session cookie on the server.
 *
 * The backend sets `Authorization` as an httpOnly cookie, so client-side
 * `document.cookie` cannot clear it. In production the cookie is scoped to a
 * parent domain (e.g. `.manivathala.com`); set AUTH_COOKIE_DOMAIN to match,
 * or the browser keeps the original cookie.
 */
export async function logout(): Promise<void> {
  const store = await cookies();
  const domain = process.env.AUTH_COOKIE_DOMAIN;

  store.set("Authorization", "", {
    path: "/",
    maxAge: 0,
    httpOnly: true,
    sameSite: "lax",
    ...(domain ? { domain, secure: true } : {}),
  });
}
