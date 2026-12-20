'use client';

import { useContext, useId, useState } from 'react';

import { LoginPrompt } from '@/components/LoginPrompt';
import { Button } from '@/components/ui/Button';
import { Disclosure } from '@/components/ui/Disclosure';
import { RollingNumber } from '@/components/ui/RollingNumber';
import { useAccountOverview } from '@/hooks/useAccountOverview';
import { requestBalanceRefresh } from '@/hooks/useAvailableBalance';
import { ENGINE_PRICE_SCALE, formatUnits } from '@/lib/format';
import { addTestFunds, AccountRequestError } from '@/lib/portfolio/api';
import { CREDIT_PRESETS, MAX_CREDIT, parseCredit, type CreditResult } from '@/lib/wallet/addFunds';
import { walletBalance } from '@/lib/wallet/balance';
import { checkWithdrawal, type WithdrawalCheck } from '@/lib/wallet/withdrawal';
import { UserContext } from '@/providers/userState';

const usd = (value: bigint) => formatUnits(value, ENGINE_PRICE_SCALE, 2);
const whole = (value: bigint) => value.toLocaleString('en-US');

function creditProblem(result: CreditResult): string {
  if (result.ok) return '';
  switch (result.problem) {
    case 'empty':
      return 'Enter an amount.';
    case 'not-a-number':
      return 'Enter a number, like 1,000.';
    case 'not-whole':
      return 'Test funds come in whole USDC.';
    case 'too-small':
      return 'Add at least 1 USDC.';
    case 'too-large':
      return `Add at most ${whole(MAX_CREDIT)} USDC at a time.`;
  }
}

function withdrawalMessage(check: WithdrawalCheck): string {
  if (check.ok) return `This would send ${usd(check.amount)} USDC. Nothing was sent: this is only a test.`;
  switch (check.problem) {
    case 'no-address':
      return 'Enter an address to send to.';
    case 'bad-address':
      return 'That is not an address: it starts with 0x and has 40 more letters and digits.';
    case 'no-amount':
      return 'Enter an amount.';
    case 'too-much':
      return `The most you can withdraw is ${usd(check.max)}.`;
  }
}

export function WalletScreen() {
  const { user } = useContext(UserContext);
  if (!user.isLoggedIn) return <LoginPrompt message="Log in to see your wallet" />;
  return <Wallet />;
}

function Wallet() {
  const overview = useAccountOverview(true);
  const ready = overview.status === 'ready';
  const inPositions = overview.positions.reduce((sum, p) => sum + BigInt(p.initialMargin), 0n);
  const balance = walletBalance({ available: overview.available, inPositions, inOrders: overview.locked });

  const [amountText, setAmountText] = useState(whole(CREDIT_PRESETS[0]!));
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState('Test USDC has no real value.');
  const credit = parseCredit(amountText);
  const amountId = useId();

  const [to, setTo] = useState('');
  const [out, setOut] = useState('');
  const [withdrawal, setWithdrawal] = useState('');

  async function add() {
    if (!credit.ok) return;
    setAdding(true);
    try {
      await addTestFunds(credit.credit);
      setMessage(`Added ${whole(credit.credit)} test USDC.`);
      requestBalanceRefresh();
      overview.refresh();
    } catch (failure) {
      setMessage(
        failure instanceof AccountRequestError
          ? `Could not add funds: ${failure.message}`
          : 'Could not add funds. Try again.',
      );
    } finally {
      setAdding(false);
    }
  }

  if (overview.status === 'error') {
    return (
      <p role="alert" className="mx-auto max-w-[720px] pt-16 text-center text-muted">
        Your wallet could not be loaded. Check your connection and refresh the page.
      </p>
    );
  }

  const parts = [
    { key: 'available', label: 'Available', value: overview.available, color: 'bg-text' },
    { key: 'inPositions', label: 'In positions', value: inPositions, color: 'bg-accent' },
    { key: 'inOrders', label: 'In orders', value: overview.locked, color: 'bg-control-line' },
  ] as const;

  return (
    <div className="mx-auto w-full max-w-[720px] pb-16 pt-[clamp(20px,5vw,72px)] text-center">
      <h1 className="text-[17px] font-medium text-muted">Wallet balance</h1>
      <div className="num-lg text-[clamp(46px,7vw,96px)] leading-[1.15]">
        {ready ? <RollingNumber value={usd(balance.total)} /> : '--'}
      </div>
      <p className="text-muted">test USDC</p>

      <div className="mt-11 flex h-2 gap-1" aria-hidden="true">
        {balance.total === 0n ? (
          <div className="flex-1 rounded bg-track" />
        ) : (
          parts.map((part) =>
            balance.shares[part.key] > 0n ? (
              <div
                key={part.key}
                className={`rounded ${part.color}`}
                style={{ flex: `${Number(balance.shares[part.key])} 1 0`, transition: 'flex var(--dur-fade) var(--ease)' }}
              />
            ) : null,
          )
        )}
      </div>
      <div className="flex flex-wrap justify-center gap-x-8 gap-y-2 pt-[18px]">
        {parts.map((part) => (
          <div key={part.key} className="flex items-center gap-2.5">
            <span className={`h-[9px] w-[9px] rounded-full ${part.color}`} />
            <span className="text-muted">{part.label}</span>
            <span className="font-medium">{ready ? usd(part.value) : '--'}</span>
          </div>
        ))}
      </div>

      <section className="pt-[60px]" aria-label="Add test funds">
        <div className="flex flex-wrap justify-center gap-2.5">
          {CREDIT_PRESETS.map((preset) => {
            const on = credit.ok && credit.credit === preset;
            return (
              <button
                key={preset.toString()}
                type="button"
                aria-pressed={on}
                onClick={() => setAmountText(whole(preset))}
                className={`min-h-12 rounded-full border px-5 font-medium ${on ? 'border-text text-text' : 'border-track text-muted'}`}
              >
                {whole(preset)}
              </button>
            );
          })}
        </div>
        <label htmlFor={amountId} className="mt-4 block text-sm text-muted">
          Or type an amount
        </label>
        <input
          id={amountId}
          inputMode="numeric"
          value={amountText}
          onChange={(e) => setAmountText(e.target.value)}
          className="mx-auto mt-1.5 block min-h-[52px] w-full max-w-[280px] rounded-xl border border-control-line bg-surface px-4 text-center text-base"
        />
        <Button onClick={add} disabled={!credit.ok || adding} className="mt-5 min-h-[54px] min-w-[280px] text-base">
          {adding ? 'Adding…' : credit.ok ? `Add ${whole(credit.credit)} test USDC` : creditProblem(credit)}
        </Button>
        <p role="status" className="min-h-6 pt-3.5 text-muted">
          {message}
        </p>

        <Disclosure labels={{ closed: 'Try a withdrawal', open: 'Hide withdrawal' }} className="pt-2">
          <div className="mx-auto flex max-w-[400px] flex-col gap-3.5 px-1 pb-1 pt-[18px] text-left">
            <p className="text-sm text-muted">Simulated: test USDC cannot leave PerpX, and nothing is sent.</p>
            <label className="flex flex-col gap-1.5">
              Send to address
              <input
                placeholder="0x"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setWithdrawal('');
                }}
                className="min-h-[52px] w-full rounded-xl border border-control-line bg-surface px-4 text-base"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              Amount
              <input
                inputMode="decimal"
                value={out}
                onChange={(e) => {
                  setOut(e.target.value);
                  setWithdrawal('');
                }}
                className="min-h-[52px] w-full rounded-xl border border-control-line bg-surface px-4 text-base"
              />
            </label>
            <Button
              variant="secondary"
              onClick={() =>
                setWithdrawal(withdrawalMessage(checkWithdrawal({ address: to, amountText: out, available: overview.available })))
              }
            >
              Test this withdrawal
            </Button>
            <p role="status" className="min-h-6 text-muted">
              {withdrawal}
            </p>
          </div>
        </Disclosure>

        <div className="pt-4">
          <Button variant="secondary" disabled aria-describedby="reset-reason">
            Reset account
          </Button>
          <p id="reset-reason" className="pt-2 text-sm text-muted">
            Not available yet: the exchange cannot reset an account.
          </p>
        </div>
      </section>
    </div>
  );
}
