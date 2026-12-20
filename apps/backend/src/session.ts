import type { CookieOptions } from 'express';
import { config } from '../config.js';

/** The Authorization cookie, as /signin has always set it: httpOnly, and scoped to the parent domain in production. */
export function sessionCookieOptions(): CookieOptions {
  if (config.ENVIRONMENT === 'local' || config.ENVIRONMENT === 'development') {
    return { httpOnly: true, secure: false, sameSite: 'lax' };
  }
  return { domain: '.manivathala.com', httpOnly: true, secure: true, sameSite: 'lax' };
}
