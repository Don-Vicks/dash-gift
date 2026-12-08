'use client';
// "My bank account": pick the bank, type the 10-digit number, see the name the bank has, confirm. Paj (paj.cash) gives a
// Solana address that pays that account in naira; Dash sends dollars (USDC) there. Nothing moves until she confirms.
import { useEffect, useMemo, useState } from 'react';
import { Button, Caption, Note, cx, inputCls } from '@/components/ui';
import { ApiError, pajAccount, pajBanks } from '@/lib/client/api';
import { searchBanks } from '@/lib/client/banks';
import { formatNaira } from '@/lib/client/format';
import type { PajAccountResponse, PajBanksResponse } from '@/lib/api-contract';

export type BankAccount = PajAccountResponse;
export const BANK_LABEL = 'My bank account';

let banksOnce: Promise<PajBanksResponse> | null = null;
/** Whether bank cash-out is on, the bank list and Paj's rate. One request per page load. */
export function usePajBanks(): PajBanksResponse | null {
  const [v, setV] = useState<PajBanksResponse | null>(null);
  useEffect(() => {
    banksOnce ??= pajBanks().catch(() => ({ enabled: false, banks: [], ngnPerUsd: null }));
    let live = true;
    void banksOnce.then((r) => { if (live) setV(r); });
    return () => { live = false; };
  }, []);
  return v;
}

/** "About ₦21,550" for a bank cash-out at Paj's rate, or null while the rate isn't known. Not a promise: Paj sets it. */
export function useBankNaira(usd: number | null | undefined): number | null {
  const info = usePajBanks();
  return usd != null && Number.isFinite(usd) && info?.ngnPerUsd ? usd * info.ngnPerUsd : null;
}

/** The made-up account the demo shows after any 10 digits. Nothing is looked up and nothing can be paid to it. */
export function demoAccount(bank: string, digits: string): BankAccount {
  return { accountName: 'ADA OKAFOR (demo)', bank, last4: digits.slice(-4), address: '' };
}

export function BankPayout({ usd, account, onAccount, demo }: {
  usd: number | null;
  account: BankAccount | null;
  onAccount: (a: BankAccount | null) => void;
  /** Demo: the real bank picker, but "Check account" shows a made-up name and never calls the bank. */
  demo?: boolean;
}) {
  const info = usePajBanks();
  const [query, setQuery] = useState('');
  const [bank, setBank] = useState<{ code: string; name: string } | null>(null);
  const [number, setNumber] = useState('');
  const [found, setFound] = useState<BankAccount | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const matches = useMemo(() => (info?.banks.length ? searchBanks(info.banks, query) : []), [info, query]);
  const estimate = usd != null && info?.ngnPerUsd ? usd * info.ngnPerUsd : null;
  const digits = number.replace(/\D/g, '');

  const check = async () => {
    if (!bank || digits.length !== 10) return;
    if (demo) { setErr(null); setFound(demoAccount(bank.name, digits)); return; }
    setBusy(true); setErr(null); setFound(null);
    try {
      setFound(await pajAccount({ bankCode: bank.code, accountNumber: digits }));
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "We couldn't reach the bank just now. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (account) {
    return (
      <div className="enter flex flex-col gap-3">
        <div className="rounded-[20px] border-[2.5px] border-primary bg-card p-4">
          <p className="text-sm text-muted-foreground">Naira goes to</p>
          <p className="mt-0.5 text-lg font-[650]">{account.accountName}</p>
          <p className="text-sm text-muted-foreground">{account.bank} · ••••{account.last4}</p>
        </div>
        {estimate != null ? <Note>About {formatNaira(estimate)} lands in this account. Paj sets the final rate when it pays.</Note> : null}
        <Button variant="link" onClick={() => { onAccount(null); setFound(null); }}>Use a different account</Button>
      </div>
    );
  }

  return (
    <div className="enter flex flex-col gap-3">
      {demo ? <Note>Demo: pick any bank and type any 10 digits. We show a made-up name, and nothing is checked or paid.</Note>
        : info?.mock ? <Note>Test mode: these banks and names are made up. Nothing is paid.</Note> : null}
      {!bank ? (
        <>
          <label htmlFor="bank-q" className="text-sm font-medium text-muted-foreground">Your bank</label>
          <input id="bank-q" className={inputCls} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search, e.g. Opay or GTB" autoComplete="off" />
          {matches.length ? (
            <div role="listbox" aria-label={query.trim() ? 'Banks' : 'Popular banks'} className="flex flex-col overflow-hidden rounded-[14px] border border-border">
              {matches.map((b) => (
                <button key={b.code} type="button" role="option" aria-selected={false} onClick={() => { setBank(b); setQuery(''); }}
                  className="min-h-12 border-b border-border px-4 text-left last:border-b-0 hover:bg-muted">{b.name}</button>
              ))}
            </div>
          ) : query.trim() && info ? <Caption>No bank by that name. Try a shorter word.</Caption> : null}
        </>
      ) : (
        <>
          <div className="flex items-center justify-between rounded-[14px] bg-muted px-4 py-3">
            <span className="font-semibold">{bank.name}</span>
            <button type="button" className="text-sm font-semibold text-primary" onClick={() => { setBank(null); setFound(null); setErr(null); }}>Change</button>
          </div>
          <label htmlFor="acct-no" className="text-sm font-medium text-muted-foreground">Account number</label>
          <input id="acct-no" className={cx(inputCls, 'tabular tracking-wider')} value={number} inputMode="numeric" maxLength={14}
            onChange={(e) => { setNumber(e.target.value); setFound(null); setErr(null); }} placeholder="10 digits" autoComplete="off" />
          {found ? (
            <div className="rounded-[20px] border-[1.5px] border-border bg-card p-4" aria-live="polite">
              <p className="text-sm text-muted-foreground">{demo ? 'In a real gift, the bank shows the name here' : 'The bank says this account belongs to'}</p>
              <p className="mt-0.5 text-lg font-[650]">{found.accountName}</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button onClick={() => onAccount(found)}>That&apos;s me</Button>
                <Button variant="ghost" onClick={() => { setFound(null); setNumber(''); }}>Not me</Button>
              </div>
            </div>
          ) : (
            <Button variant="soft" onClick={() => void check()} disabled={busy || digits.length !== 10}>{busy ? 'Asking the bank…' : demo ? 'Check account (demo)' : 'Check account'}</Button>
          )}
          {err ? <p role="alert" className="text-sm text-accent-foreground">{err}</p> : null}
        </>
      )}
      <Caption>Paj (paj.cash) checks the account and pays the naira. Dash only needs your account number. It never asks for your BVN, card, bank PIN or OTP, and doesn&apos;t keep your account number.</Caption>
    </div>
  );
}
