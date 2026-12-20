import { API_BASE } from '@/lib/config';

/**
 * Test USDC on a new test account. Mirrors DEMO_CREDIT_USDC in apps/backend/src/handlers/demo.ts, which is
 * what is actually credited.
 */
export const DEMO_CREDIT_USDC = 25_000;

export type AuthResult = { ok: true } | { ok: false; error: string };

type ErrorBody = { message?: unknown; error?: { issues?: { path: (string | number)[]; message: string }[] } };

/** The backend's validation issues or message, as one line a person can read. */
function errorFrom(body: ErrorBody | null, fallback: string): string {
  const issues = body?.error?.issues;
  if (issues?.length) return issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('. ');
  return typeof body?.message === 'string' ? body.message : fallback;
}

async function post(path: string, body: unknown, fallback: string): Promise<AuthResult> {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // The backend answers with the httpOnly Authorization cookie; never build it here.
      credentials: 'include',
      body: JSON.stringify(body ?? {}),
    });
    if (res.ok) return { ok: true };
    const data = (await res.json().catch(() => null)) as ErrorBody | null;
    return { ok: false, error: errorFrom(data, fallback) };
  } catch {
    return { ok: false, error: 'Unable to connect to the server. Please try again.' };
  }
}

/** POST /signin, as the old Login screen did. */
export function signIn(username: string, password: string): Promise<AuthResult> {
  return post('/signin', { username, password }, 'Invalid username or password');
}

/** POST /signup, as the old SignUp screen did, then sign in with the same details. */
export async function signUp(name: string, username: string, password: string): Promise<AuthResult> {
  const created = await post('/signup', { name, username, password }, 'Unable to create account');
  return created.ok ? signIn(username, password) : created;
}

/** POST /signin/demo: a fresh test account, signed in with an isDemo session. */
export function openTestAccount(): Promise<AuthResult> {
  return post('/signin/demo', {}, 'Could not open the test account. Please try again.');
}
