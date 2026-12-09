'use client';
// The live guest board: GET /api/spray/<envelope> (claim memos and block times on chain), shown with GuestBoard.
// It asks again every 10 s only while shares are still waiting and the tab is on screen, and stops after 3 min with
// nothing new or 10 min in all. With the seed, only the shares it derives count (a stranger's tx can't add a row).
// While it loads, or if a fetch fails, the last board (or a placeholder) stays up: never an error screen.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SprayStateResponse } from '@/lib/api-contract';
import { Skeleton } from '@/components/ui';
import { getSpray } from '@/lib/client/api';
import { BOARD_POLL_MS, crownOf, isEqualSplitRaw, rankOf, shouldPoll } from '@/lib/client/party-stats';
import { SPRAY_MAX_SHARES, seedShares, sharePubkeys } from '@/lib/client/spray';
import { GuestBoard } from './GuestBoard';

type View = SprayStateResponse;

/** USDC still in the shares this board counts, as a raw string ('0' when none). */
const leftOf = (shares: View['shares']) => shares.filter((s) => s.status === 'funded').reduce((t, s) => t + BigInt(s.usdcRaw), 0n).toString();

export function LiveGuestBoard({ pk, shares = 10, seed, youIndex, initial, onLeft }: {
  pk: string;
  shares?: number;
  seed?: Uint8Array | null;
  /** The share this phone caught (the 'already' screen). */
  youIndex?: number;
  /** A board the page already fetched, so it isn't asked for twice. */
  initial?: View | null;
  /** The USDC left, each time the board changes. */
  onLeft?: (leftRaw: string) => void;
}) {
  const [state, setState] = useState<View | null>(initial?.found ? initial : null);
  const keys = useMemo(() => (seed ? sharePubkeys(seed, SPRAY_MAX_SHARES) : null), [seed]);
  const own = useMemo(() => (state ? (keys ? seedShares(keys, state.shares) : state.shares) : []), [keys, state]);
  const left = state ? leftOf(own) : null;
  // A share drained but not read yet ('empty') is a catch on its way: keep asking until it shows.
  const leftRef = useRef<string | null>(null);
  leftRef.current = left === '0' && own.some((s) => s.status === 'empty') ? 'pending' : left;

  useEffect(() => { if (left != null) onLeft?.(left); }, [left, onLeft]);

  useEffect(() => {
    let live = true;
    const start = Date.now();
    let changed = start;
    let sig = '';
    const tick = () => getSpray(pk, shares).then((r) => {
      if (!live || !r.found) return;
      const next = r.shares.map((s) => `${s.index}:${s.status}`).join(',');
      if (next !== sig) { sig = next; changed = Date.now(); }
      setState(r);
    }).catch(() => undefined); // keep the last board
    if (!initial?.found) void tick();
    const t = setInterval(() => {
      const now = Date.now();
      // Nothing left to catch, or it has run long enough: stop for good.
      if (!shouldPoll(leftRef.current, true, { sinceStartMs: now - start, sinceChangeMs: now - changed })) { clearInterval(t); return; }
      if (document.visibilityState === 'visible') void tick();
    }, BOARD_POLL_MS);
    return () => { live = false; clearInterval(t); };
  }, [pk, shares, initial]);

  if (!state) {
    return (
      <div className="mt-6 flex flex-col gap-2.5" aria-live="polite">
        <Skeleton className="h-3 w-full rounded-full" />
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-16 w-full rounded-[18px]" />
        <Skeleton className="h-16 w-full rounded-[18px]" />
        <span className="sr-only">Loading who caught what</span>
      </div>
    );
  }

  const rate = state.ngnPerUsd ?? null;
  const toNgn = (raw: string | bigint) => (rate ? (Number(raw) / 1e6) * rate : null);
  // Newest first: the reverse of the order they were caught (ties by index, a catch with no time yet is the newest).
  const caught = own.filter((s) => s.status === 'caught').sort((a, b) => {
    const ta = a.caughtAt ?? Infinity, tb = b.caughtAt ?? Infinity;
    return ta !== tb ? tb - ta : b.index - a.index;
  });
  const rows = caught.map((c) => ({ key: c.pubkey, name: c.name ?? '', ngn: toNgn(c.usdcRaw) }));
  const equal = isEqualSplitRaw(own.map((s) => BigInt(s.usdcRaw)));
  const crownKey = !equal && rate ? crownOf(rows)?.key ?? null : null;
  const you = youIndex != null ? own.find((s) => s.index === youIndex && s.status === 'caught') : undefined;
  // A rank only when her catch has a block time: never an estimate.
  const rank = you && you.caughtAt != null ? rankOf(own, you.index) : null;
  return (
    <GuestBoard rows={rows} n={state.n} leftNgn={left != null ? toNgn(left) : null} back={own.filter((s) => s.status === 'reclaimed').length}
      crownKey={crownKey} youKey={you?.pubkey} rank={rank} />
  );
}
