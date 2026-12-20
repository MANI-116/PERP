'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import { Logo } from '@/components/shell/Logo';
import { Button } from '@/components/ui/Button';
import { Disclosure } from '@/components/ui/Disclosure';
import { DEMO_CREDIT_USDC, signIn, signUp } from './api';

const inputClass =
  'min-h-[52px] w-full rounded-xl border border-control-line bg-surface px-4 text-base disabled:opacity-60';

const quietButton =
  'mx-auto block min-h-11 border-0 bg-transparent p-0 font-medium text-muted underline decoration-control-line underline-offset-[5px] hover:text-text';

/**
 * Sign in, from design/perpx-design/desktop/SignIn.dc.html. The one-click test account comes first; your
 * own username and password open on click. Creating an account (the old sign-up) is the same form plus a name.
 */
export function SignInScreen({
  initialMode = 'signin',
  onSignedIn,
}: {
  initialMode?: 'signin' | 'create';
  /** After a successful sign-in. Default: open Trade. */
  onSignedIn?: () => void;
}) {
  const router = useRouter();
  const [mode, setMode] = useState(initialMode);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const creating = mode === 'create';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = creating ? await signUp(name, username, password) : await signIn(username, password);
    if (result.ok) {
      if (onSignedIn) onSignedIn();
      else {
        router.replace('/trade');
        router.refresh();
      }
      return;
    }
    setError(result.error);
    setBusy(false);
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="page-wrapper py-[18px]">
        <Logo />
      </header>
      <main className="flex flex-1 items-center justify-center px-5 pt-6 pb-[90px]">
        <div className="w-full max-w-[400px]">
          <h1 className="num-lg text-[40px] leading-[1.1]">Take a look around</h1>
          <p className="pt-3.5 pb-7 text-[17px] text-muted">
            The test account is ready to trade, with {DEMO_CREDIT_USDC.toLocaleString('en-US')} in test USDC.
          </p>
          <Link
            href="/start"
            className="inline-flex min-h-[54px] w-full items-center justify-center rounded-full bg-text px-6 text-base font-medium text-bg active:scale-[0.98]"
          >
            Open the test account
          </Link>

          <Disclosure
            className="mt-[18px]"
            defaultOpen={initialMode === 'create'}
            labels={{ closed: 'Use username and password', open: 'Hide username and password' }}
          >
            <form onSubmit={submit} className="flex flex-col gap-4 px-1 pt-3.5 pb-1">
              {creating && (
                <label className="flex flex-col gap-1.5">
                  Name
                  <input
                    className={inputClass}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoComplete="name"
                    required
                    disabled={busy}
                  />
                </label>
              )}
              <label className="flex flex-col gap-1.5">
                Username
                <input
                  className={inputClass}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  required
                  disabled={busy}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                Password
                <input
                  className={inputClass}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={creating ? 'new-password' : 'current-password'}
                  minLength={creating ? 6 : undefined}
                  required
                  disabled={busy}
                />
              </label>
              {error && (
                <p role="alert" className="text-sm text-short">
                  {error}
                </p>
              )}
              <Button type="submit" variant="secondary" className="min-h-[52px]" disabled={busy}>
                {busy ? (creating ? 'Creating account…' : 'Logging in…') : creating ? 'Create account' : 'Log in'}
              </Button>
              <button
                type="button"
                className={quietButton}
                onClick={() => {
                  setMode(creating ? 'signin' : 'create');
                  setError(null);
                }}
              >
                {creating ? 'I already have an account' : 'Create an account'}
              </button>
            </form>
          </Disclosure>
        </div>
      </main>
    </div>
  );
}
