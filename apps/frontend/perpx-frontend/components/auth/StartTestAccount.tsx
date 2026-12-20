'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';

import { Logo } from '@/components/shell/Logo';
import { Button } from '@/components/ui/Button';
import { WakingFlow } from '@/components/waking/WakingFlow';
import type { ProbeDeps } from '@/lib/waking/probes';
import type { ServiceId } from '@/lib/waking/state';
import { DEMO_CREDIT_USDC, openTestAccount } from './api';

type Step = { kind: 'opening' } | { kind: 'failed'; error: string };

/**
 * Open the test account: wake the services (the Waking screen shows only if they do not all answer within
 * 800 ms), then create a fresh test account and go to Trade.
 */
export function StartTestAccount({
  deps,
  urls,
  onSignedIn,
}: {
  deps?: ProbeDeps;
  urls?: Record<ServiceId, string>;
  /** After the account is open. Default: open Trade. */
  onSignedIn?: () => void;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ kind: 'opening' });

  const open = useCallback(async () => {
    setStep({ kind: 'opening' });
    const result = await openTestAccount();
    if (result.ok) {
      if (onSignedIn) onSignedIn();
      else {
        router.replace('/trade');
        router.refresh();
      }
    } else {
      setStep({ kind: 'failed', error: result.error });
    }
  }, [router, onSignedIn]);

  return (
    <WakingFlow
      onReady={() => void open()}
      readyText={`Your test account opens with ${DEMO_CREDIT_USDC.toLocaleString('en-US')} test USDC.`}
      deps={deps}
      urls={urls}
    >
      <div className="flex min-h-dvh flex-col">
        <header className="page-wrapper py-[18px]">
          <Logo />
        </header>
        <main className="flex flex-1 flex-col items-center justify-center gap-6 px-5 pb-[90px] text-center">
          {step.kind === 'opening' ? (
            <p role="status" className="num-lg text-[32px]">
              Opening your test account…
            </p>
          ) : (
            <>
              <p role="alert" className="max-w-[40ch] text-[17px]">
                {step.error}
              </p>
              <Button className="min-h-[54px] min-w-[220px]" onClick={() => void open()}>
                Try again
              </Button>
              <Link href="/login" className="text-muted underline decoration-control-line underline-offset-[5px]">
                Log in instead
              </Link>
            </>
          )}
        </main>
      </div>
    </WakingFlow>
  );
}
