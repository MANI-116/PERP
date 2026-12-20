import { cookies } from 'next/headers';
import jwt from 'jsonwebtoken';

import { Landing } from '@/components/landing/Landing';

export const dynamic = 'force-dynamic';

/** True when the request carries a valid session. Reads only the cookie: the landing never needs the backend. */
async function hasSession(): Promise<boolean> {
  const passcode = process.env.JWT_PASS;
  const token = (await cookies()).get('Authorization')?.value;
  if (!passcode || !token) return false;
  try {
    jwt.verify(token, passcode);
    return true;
  } catch {
    return false;
  }
}

export default async function LandingPage() {
  return <Landing isLoggedIn={await hasSession()} />;
}
