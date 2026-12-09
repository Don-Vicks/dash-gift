'use client';
// "How do you want it?" Choice cards are a radiogroup. Badge lines show on the picked card.
import { CoinLogo } from '@/components/CoinLogo';
import { useEffect, useId, useState } from 'react';
import { PublicKey } from '@solana/web3.js';
import type { Pick, PickQuote } from '@/lib/types';
import type { BadgeResponse, HistoryResponse } from '@/lib/api-contract';
import { getHistory } from '@/lib/client/api';
import { BottomActions, Button, Caption, CgCredit, CheckIcon, Screen, Skeleton, cx, inputCls } from '@/components/ui';
import { Sparkline } from '@/components/Sparkline';
import { formatNaira, formatNairaPrice, formatPct, formatUsd, formatUsdShort, quoteParts, sixMonthValue, top10Words } from '@/lib/client/format';
import { FIRST_PICKS, US_MARKET_PICKS, findPick, perUnit, usMarketOpen, words } from '@/lib/client/picks';

export function BadgeLines({ badge }: { badge?: BadgeResponse | null }) {
  if (badge === undefined) return null;
  if (badge === null) return <div className="mt-2 flex flex-col gap-1.5 border-t border-border pt-2.5"><Skeleton className="w-40" /><Skeleton className="w-52" /></div>;
  return (
    <div className="mt-2 border-t border-border pt-2.5 text-sm leading-[22px]">
      {badge.verdict !== 'refused' ? <p className="mb-1 font-[650] text-gold-text">★ Checked: a real coin, not a copy</p> : null}
      <ul className="flex flex-col gap-0.5">
        {badge.lines.slice(0, 3).map((l) => (
          <li key={l.code} className="flex items-start gap-2">
            <span aria-hidden className={cx('mt-[3px] flex h-4 w-4 flex-none items-center justify-center rounded-full text-[11px] font-bold', l.ok ? 'bg-secondary text-secondary-foreground' : 'bg-accent text-accent-foreground')}>{l.ok ? '✓' : 'i'}</span>
            <span>{l.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---- 6-month naira history (Tier 2) ----
// The data was always there; the line sat blank because it only asked once the card scrolled into view, and a cold
// server can take several seconds per pick (gold shares need two CoinGecko calls). So: prefetch every pick as soon
// as the choice screen opens (the cards behind "more" are ready when they appear), show a skeleton while waiting,
// and retry a failed fetch once (a dropped request no longer hides the line for the whole visit).
const historyCache = new Map<string, Promise<HistoryResponse | null>>();
const loadHistory = (id: string) => {
  let p = historyCache.get(id);
  if (!p) {
    p = getHistory(id, 180)
      .catch(() => new Promise<HistoryResponse>((ok) => setTimeout(ok, 1500)).then(() => getHistory(id, 180)))
      .catch(() => null);
    historyCache.set(id, p);
  }
  return p;
};
export const prefetchHistory = (ids: string[]) => { ids.forEach((id) => { void loadHistory(id); }); };
function HistoryLine({ id, pickId, amountNgn, nowPriceNgn }: { id?: string; pickId: string; amountNgn: number; nowPriceNgn?: number }) {
  const [hist, setHist] = useState<HistoryResponse | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void loadHistory(pickId).then((h) => { if (live) setHist(h); });
    return () => { live = false; };
  }, [pickId]);
  const v = hist ? sixMonthValue(hist.points, amountNgn, nowPriceNgn) : null;
  if (hist === null || (hist && v == null)) return null;
  const up = v != null && v >= amountNgn;
  // A move under 2% (Dollars, T-bills) is small change, not a loss or a win: grey, not red or green.
  const small = v != null && Math.abs(v - amountNgn) / amountNgn < 0.02;
  return (
    <p id={id} className="col-span-3 min-h-5 text-[13px] leading-5 text-muted-foreground">
      {v == null ? <Skeleton className="w-56" /> : (
        <>{formatNaira(amountNgn)} of this 6 months ago would be <span className={cx('tabular font-semibold', small ? 'text-muted-foreground' : up ? 'text-up' : 'text-down')}>{formatNaira(Math.round(v / 10) * 10)}</span> today</>
      )}
    </p>
  );
}

function ChoiceCard({ pick, quote, selected, onSelect, badge, giftUsd, giftNgn, marketClosed }: {
  pick: Pick; quote?: PickQuote; selected: boolean; onSelect: () => void; badge?: BadgeResponse | null; giftUsd: number | null; giftNgn: number | null; marketClosed: boolean;
}) {
  const w = words(pick);
  const pct = formatPct(quote?.change7dPct);
  // A radio reads its children as one flat name, so name it by its title and read the rest as its description.
  const id = useId();
  return (
    <div
      role="radio"
      aria-checked={selected}
      aria-label={w.card}
      aria-describedby={`${id}-price ${id}-steady ${id}-pct ${id}-closed ${id}-hist ${id}-badge`}
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onSelect(); } }}
      className={cx(
        'grid min-h-[76px] cursor-pointer grid-cols-[44px_1fr_auto] items-center gap-x-3 gap-y-1 rounded-[20px] bg-card p-3.5 text-card-foreground transition-[border-color,box-shadow] duration-150',
        selected ? 'border-[2.5px] border-primary p-[12.5px] shadow-[0_0_0_4px_rgb(15_107_69/0.10)]' : 'border-[1.5px] border-border',
      )}
    >
      <CoinLogo mint={pick.mint} mark={w.mark} />
      <span className="min-w-0">
        <span className="block font-[650] leading-5">{w.card}</span>
        <span id={`${id}-price`} className="tabular block text-sm text-muted-foreground">
          {quote ? `${formatNairaPrice(quote.priceNgn)} ${perUnit(pick)}` : <Skeleton className="w-28" />}
          {pick.id === 'usdc' && giftUsd ? <span className="sr-only"> (about {formatUsd(giftUsd)})</span> : null}
        </span>
        {w.steady ? <span id={`${id}-steady`} className="block text-[13px] leading-5 text-muted-foreground">{w.steady}</span> : null}
      </span>
      <span className="flex flex-col items-end gap-1 text-right">
        {selected ? <span className="check-in flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground"><CheckIcon size={14} /><span className="sr-only">Selected</span></span> : <Sparkline points={quote?.sparkline7d} dir={pct.dir} />}
        <span id={`${id}-pct`} className={cx('tabular text-[13px] font-semibold', pct.dir === 'up' && 'text-up', pct.dir === 'down' && 'text-down')}>
          {pct.text} <span className="font-normal text-muted-foreground">7 days</span>
        </span>
      </span>
      {marketClosed && US_MARKET_PICKS.includes(pick.id) ? (
        <p id={`${id}-closed`} className="col-span-3 text-[13px] leading-5 text-muted-foreground">The US market is closed now. The price can jump when it opens. Dollars are the steadiest choice.</p>
      ) : null}
      {findPick(pick.id) ? <HistoryLine id={`${id}-hist`} pickId={pick.id} amountNgn={giftNgn && giftNgn > 0 ? Math.round(giftNgn / 100) * 100 : 20_000} nowPriceNgn={quote?.priceNgn} /> : null}
      {selected ? <div id={`${id}-badge`} className="col-span-3"><BadgeLines badge={badge} /></div> : null}
    </div>
  );
}

export function Choose({ from, giftNgn, giftUsd, picks, quotes, selectedId, onSelect, badges, onNext, onPaste, pasteBusy, pasteError, nextLabel = 'Next: where to keep it', banner, onBack }: {
  from: string; giftNgn: number | null; giftUsd: number | null; picks: Pick[]; quotes: Record<string, PickQuote>;
  selectedId: string | null; onSelect: (p: Pick) => void; badges: Record<string, BadgeResponse | null>;
  onNext: () => void; onPaste: (mint: string) => void; pasteBusy: boolean; pasteError: string | null; nextLabel?: string;
  banner?: React.ReactNode; onBack?: () => void;
}) {
  const [more, setMore] = useState(false);
  // Checked after load, in the browser, so the server and browser render the same first screen.
  const [marketClosed, setMarketClosed] = useState(false);
  useEffect(() => { setMarketClosed(!usMarketOpen()); }, []);
  useEffect(() => { prefetchHistory(picks.filter((p) => findPick(p.id)).map((p) => p.id)); }, [picks]);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [mint, setMint] = useState('');
  const [mintErr, setMintErr] = useState<string | null>(null);

  const first = picks.filter((p) => FIRST_PICKS.includes(p.id) || p.id === selectedId || !findPick(p.id));
  const rest = picks.filter((p) => !first.includes(p));
  const shown = more ? picks : first;

  const check = () => {
    const v = mint.trim();
    try { new PublicKey(v); } catch { setMintErr("That doesn't look like a coin address. Check you copied all of it."); return; }
    setMintErr(null);
    onPaste(v);
  };

  return (
    <Screen className="[&_input]:scroll-mb-28">
      {banner}
      {onBack ? <div className="-mb-2"><button type="button" onClick={onBack} className="min-h-12 text-sm font-medium text-primary underline underline-offset-[3px]">Back</button></div> : null}
      <header className="enter pt-2">
        <h1 className="title">{giftNgn == null ? <Skeleton className="h-7 w-32" /> : formatNaira(giftNgn)} from {from}. How do you want it?</h1>
        <p className="mt-2 text-muted-foreground">Pick one. You can change your mind until you confirm.</p>
      </header>

      <div role="radiogroup" aria-label="How do you want your gift?" className="enter-2 mt-5 flex flex-col gap-2.5">
        {shown.map((p) => (
          <ChoiceCard key={p.id} pick={p} quote={quotes[p.id]} selected={selectedId === p.id} onSelect={() => onSelect(p)} badge={selectedId === p.id ? badges[p.mint] : undefined} giftUsd={giftUsd} giftNgn={giftNgn} marketClosed={marketClosed} />
        ))}
        {!more && rest.length > 0 ? (
          <button type="button" onClick={() => setMore(true)} className="grid min-h-[64px] grid-cols-[44px_1fr_auto] items-center gap-3 rounded-[20px] border-[1.5px] border-dashed border-input bg-transparent p-3.5 text-left">
            <span aria-hidden className="flex h-11 w-11 items-center justify-center rounded-full bg-muted text-xl font-bold">+</span>
            <span className="font-[650]">{rest.filter((p) => p.shelf === 'stocks').length ? 'Tesla, Nvidia, S&P 500 shares' : 'More choices'}{rest.some((p) => p.shelf === 'gold') ? (first.some((p) => p.shelf === 'gold') ? ', more gold' : ', gold') : ''}</span>
            <span className="text-sm text-muted-foreground">{rest.length} more</span>
          </button>
        ) : null}
      </div>

      <div className="mt-3 text-[13px] leading-[18px] text-muted-foreground">
        <CgCredit parts={shown.flatMap((p) => quoteParts(quotes[p.id]))} /> ·{' '}
        <button type="button" onClick={() => setPasteOpen((v) => !v)} className="min-h-12 font-medium text-primary underline underline-offset-[3px]" aria-expanded={pasteOpen}>
          Paste any other coin
        </button>
      </div>

      {pasteOpen ? (
        <div className="enter mt-1 flex flex-col gap-2">
          <label htmlFor="paste-mint" className="text-sm font-medium text-muted-foreground">The coin&apos;s address</label>
          <input id="paste-mint" className={cx(inputCls, 'font-mono text-sm')} value={mint} onChange={(e) => setMint(e.target.value)} placeholder="Paste it here" autoComplete="off" autoCapitalize="off" spellCheck={false} />
          {mintErr || pasteError ? <p className="text-sm text-accent-foreground" role="alert">{mintErr ?? pasteError}</p> : null}
          <Button variant="ghost" onClick={check} disabled={!mint.trim() || pasteBusy}>{pasteBusy ? 'Checking with CoinGecko…' : 'Check this coin'}</Button>
          <Caption>We check every coin with CoinGecko&apos;s data before we let you pick it.</Caption>
        </div>
      ) : null}

      <BottomActions sticky>
        <Button onClick={onNext} disabled={!selectedId}>{nextLabel}</Button>
      </BottomActions>
    </Screen>
  );
}

/** CoinGecko's own numbers behind a refusal, so anyone can check them. */
function FactsTable({ facts }: { facts: NonNullable<BadgeResponse['facts']> }) {
  const rows: Array<[string, string]> = [];
  if (facts.holders != null) rows.push(['Wallets holding it', facts.holders.toLocaleString('en-GB')]);
  if (facts.top10Pct != null) rows.push(['Share the top 10 wallets own', `${top10Words(facts.top10Pct)}%`]);
  if (facts.poolUsd != null) rows.push(['Money in its pool', formatUsdShort(facts.poolUsd)]);
  if (facts.vol24hUsd != null) rows.push(['Bought and sold in the last day', formatUsdShort(facts.vol24hUsd)]);
  rows.push(['CoinGecko coin page', facts.onCoinGecko ? 'Yes' : 'None']);
  return (
    <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 border-t border-border pt-3 text-sm leading-5">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="tabular text-right font-semibold">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Refused({ name, badge, giftNgn, onBack }: { name?: string; badge: BadgeResponse; giftNgn: number | null; onBack: () => void }) {
  const bad = badge.lines.filter((l) => !l.ok);
  // CoinGecko didn't answer: nothing is known against the coin, so don't call it a copy.
  const unchecked = badge.reasonCodes.includes('CG_UNAVAILABLE');
  return (
    <Screen>
      <div className="enter pt-10 text-center">
        <span aria-hidden className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-accent text-3xl text-accent-foreground">!</span>
        <h1 className="title mt-5">{unchecked ? <>We couldn&apos;t check this coin</> : <>We won&apos;t send this one</>}</h1>
        <p className="mt-2 text-muted-foreground">
          {unchecked
            ? <>CoinGecko didn&apos;t answer us just now, so we won&apos;t send it yet.</>
            : <>{name ? <>It calls itself “{name}”, but we can&apos;t vouch for it.</> : <>We can&apos;t vouch for this coin.</>} It could be a copy of a real coin.</>}
        </p>
      </div>
      <div className="enter-2 mt-6 rounded-[20px] border border-border bg-card p-4">
        <p className="mb-2 font-[650]">What we found</p>
        <ul className="flex flex-col gap-2 text-[15px] leading-[22px]">
          {(bad.length ? bad : badge.lines).map((l) => (
            <li key={l.code} className="flex gap-2"><span aria-hidden className="font-bold text-down">✕</span><span>{l.text}</span></li>
          ))}
        </ul>
        {badge.facts ? <FactsTable facts={badge.facts} /> : null}
      </div>
      <Caption className="mt-3">
        <CgCredit />{badge.source === 'fixture' && !unchecked ? ' · saved data, not live' : ''}. Your {giftNgn == null ? 'gift' : formatNaira(giftNgn)} hasn&apos;t moved.
      </Caption>
      <BottomActions><Button onClick={onBack}>Pick something else</Button></BottomActions>
    </Screen>
  );
}
