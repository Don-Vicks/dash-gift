// The guest's board on a phone (late or returning guests): who caught what, newest first, with the same rows as the
// party screen. Presentational only: LiveGuestBoard feeds it real catches, the zero-funds demo feeds it the demo shares.
import { formatNaira } from '@/lib/client/format';
import { boardHeadline } from '@/lib/client/party-stats';
import { CrownIcon } from './CrownIcon';
import type { Catch } from './PartyScreen';

export function GuestBoard({ rows, n, leftNgn, back = 0, crownKey, youKey, rank }: {
  /** Caught shares, newest first. */
  rows: Catch[];
  n: number;
  /** Naira still in the envelope; null when there is no rate (then no amount is shown). */
  leftNgn: number | null;
  /** Shares the host took back. */
  back?: number;
  /** The biggest catch in a Lucky split. */
  crownKey?: string | null;
  /** This phone's catch. */
  youKey?: string;
  /** Where this phone's catch came in (1 = first). Only shown when known. */
  rank?: number | null;
}) {
  const headline = boardHeadline({ caught: rows.length, n, leftNgn, back }, formatNaira);
  return (
    <section aria-label="Who caught what" className="mt-6">
      <div className="h-3 overflow-hidden rounded-full bg-card" aria-hidden>
        <div className="h-full rounded-full bg-gold transition-[width] duration-300" style={{ width: `${n ? Math.min(1, rows.length / n) * 100 : 0}%` }} />
      </div>
      <p className="tabular mt-3 font-display text-lg font-bold" aria-live="polite">{headline}</p>
      {rank && youKey ? <p className="mt-1 font-display text-lg font-bold text-gold">{rows.length >= n ? `You were #${rank} of ${n}` : `You were #${rank} to catch`}</p> : null}
      <ul className="mt-4 flex flex-col gap-2.5">
        {rows.map((c, i) => {
          const you = c.key === youKey;
          return (
            <li key={c.key} className={`catch-in flex items-center justify-between gap-3 rounded-[18px] border bg-card px-4 py-3 text-lg ${you ? 'border-gold shadow-[0_0_0_1px_var(--gold)]' : 'border-border'} ${i === 0 ? 'catch-flash' : ''}`}>
              <span className="flex min-w-0 items-center gap-3">
                <span aria-hidden className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-secondary font-bold">{(c.name || 'G')[0]}</span>
                {crownKey === c.key ? <><CrownIcon className="flex-none text-gold" /><span className="sr-only">Crown: </span></> : null}
                <span className="min-w-0 break-words">{c.name || 'A guest'}</span>
                {you ? <span className="flex-none rounded-full bg-gold px-2 py-0.5 text-xs font-bold text-[#150F1F]">that&apos;s you</span> : null}
              </span>
              {c.ngn != null ? <span className="tabular flex-none font-bold text-gold">{formatNaira(c.ngn)}</span> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
