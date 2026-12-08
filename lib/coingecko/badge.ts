// "Safe to gift" badge. Two tiers (see dash-spec "Safe to gift badge"):
//   Tier A: mint is on the hard-coded allowlist (PRESETS / SHELF_EXTRAS) AND CoinGecko confirms it
//           (gt_verified or a coingecko_coin_id). Live mint/freeze authority is expected and explained.
//   Tier B: anything else. Refused if any hard check fails, including Token-2022 powers read from the mint
//           account (lib/solana/mint-risk.ts). A Tier B pass returns a pick with CoinGecko's name and the
//           on-chain decimals, so a pasted coin shows its real name (logo: /api/cg/logo?mint=).
// Lines are plain English for a receiver who has never used crypto (brand.md plain-words table).
import type { BadgeFacts, BadgeLine, Pick, SafetyBadge } from '@/lib/types';
import { readMintRisk, type MintRisk, type MintRiskCode } from '@/lib/solana/mint-risk';
import { WSOL_MINT } from '@/lib/solana/constants';
import { ALL_PICKS, getTokenInfo, getTokenPools, isAllowlisted, topPool, type PoolAttrs, type TokenInfoAttrs } from './tokens';
import { cgDidNotAnswer, type Source } from './client';
import { top10Words } from '@/lib/client/format';

export const THRESHOLDS = { gtScoreMin: 50, top10MaxPct: 50, poolMinAgeHours: 72, liquidityMinUsd: 50_000, holdersMin: 100 } as const;

const line = (ok: boolean, code: string, good: string, bad: string): BadgeLine => ({ ok, code, text: ok ? good : bad });

const num = (v: unknown): number | undefined => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

/** CoinGecko's numbers behind the lines, shown on the refusal screen. Display only. */
function factsOf(attrs: TokenInfoAttrs, pool: PoolAttrs | undefined): BadgeFacts {
  return {
    holders: num(attrs.holders?.count),
    top10Pct: num(attrs.holders?.distribution_percentage?.top_10),
    poolUsd: num(pool?.reserve_in_usd),
    vol24hUsd: num(pool?.volume_usd?.h24),
    onCoinGecko: Boolean(attrs.coingecko_coin_id),
  };
}

/** Plain words for each Token-2022 power, shown when a Tier B coin is refused for it. */
export const MINT_RISK_TEXT: Record<MintRiskCode, string> = {
  PERMANENT_DELEGATE: 'Someone else can take this coin back out of your hands.',
  TRANSFER_HOOK: 'Its maker runs their own rules every time it moves, and can block it.',
  PAUSABLE: 'Its maker can stop everyone from sending or selling it.',
  TRANSFER_FEE: 'Its maker takes a cut every time it moves.',
  NON_TRANSFERABLE: "Once you have it, you can't send it on or sell it.",
  DEFAULT_FROZEN: "It arrives frozen. You can't use it until its maker says so.",
};

/** Shown when CoinGecko did not answer (rate limit, outage, timeout). Still a refusal: we never pass what we couldn't check. */
export const CG_UNAVAILABLE_TEXT = "We couldn't check this coin with CoinGecko just now. Try again in a minute.";

export type BadgeResult = SafetyBadge & { pick?: Pick };
export interface BadgeOpts {
  /** Reads the mint account's decimals and Token-2022 powers. Default: Solana RPC (never offline). */
  readMint?: (mint: string) => Promise<MintRisk>;
}

async function defaultReadMint(mint: string): Promise<MintRisk> {
  if (process.env.COINGECKO_OFFLINE === '1') throw new Error('offline: no chain reads');
  const { getConnection } = await import('@/lib/solana/rpc');
  return readMintRisk(getConnection(), mint);
}

export async function getBadge(mint: string, opts: BadgeOpts = {}): Promise<BadgeResult> {
  const allow = isAllowlisted(mint);
  // Read the mint account while CoinGecko answers. undefined = couldn't read it.
  const riskP: Promise<MintRisk | undefined> = (opts.readMint ?? defaultReadMint)(mint).catch(() => undefined);

  let attrs: TokenInfoAttrs | undefined;
  let source: Source = 'fixture';
  const unavailable = (): BadgeResult => ({
    mint, tier: allow ? 'A' : 'B', verdict: 'refused', source,
    lines: [{ ok: false, code: 'CG_UNAVAILABLE', text: CG_UNAVAILABLE_TEXT }],
    reasonCodes: ['CG_UNAVAILABLE'],
  });
  try {
    const info = await getTokenInfo(mint);
    attrs = info.data.data?.attributes;
    source = info.source;
  } catch (err) {
    // A 429 or an outage is not "no record": say we couldn't check, and still refuse.
    if (cgDidNotAnswer(err)) return unavailable();
    attrs = undefined;
  }
  if (!attrs) {
    return {
      mint, tier: allow ? 'A' : 'B', verdict: 'refused', source,
      lines: [{ ok: false, code: 'TOKEN_NOT_FOUND', text: "We can't vouch for this. CoinGecko has no record of it." }],
      reasonCodes: ['TOKEN_NOT_FOUND'],
    };
  }

  let pool: PoolAttrs | undefined;
  let poolsUnanswered = false;
  try {
    const p = await getTokenPools(mint);
    pool = topPool(p.data);
    if (p.source === 'fixture') source = 'fixture';
  } catch (err) {
    poolsUnanswered = cgDidNotAnswer(err);
    pool = undefined;
  }

  const mintLive = attrs.mint_authority === 'yes';
  const freezeLive = attrs.freeze_authority === 'yes';
  const confirmed = attrs.gt_verified === true || Boolean(attrs.coingecko_coin_id);

  const risk = await riskP;

  // ---- Tier A ----
  if (allow && confirmed) {
    const lines: BadgeLine[] = [
      { ok: true, code: 'CG_CONFIRMED', text: 'A real, well-known asset. CoinGecko lists and verifies it.' },
    ];
    const reasonCodes: string[] = [];
    // Issuer-backed stocks and gold (xStocks, PAXG) keep these on purpose; tell the receiver rather than refuse.
    const takeBack = risk?.codes.includes('PERMANENT_DELEGATE') ?? false;
    const pause = risk?.codes.includes('PAUSABLE') ?? false;
    if (takeBack) reasonCodes.push('PERMANENT_DELEGATE');
    if (pause) reasonCodes.push('PAUSABLE');
    if (takeBack || pause) {
      const can = takeBack && pause ? 'pause it or take it back' : takeBack ? 'take it back' : 'pause it';
      lines.push({ ok: true, code: 'ISSUER_CAN_TAKE_BACK', text: `The issuer can ${can}, like a broker can.` });
    }
    if (mintLive) reasonCodes.push('MINT_AUTHORITY_LIVE');
    if (freezeLive) reasonCodes.push('FREEZE_AUTHORITY_LIVE');
    if (mintLive) lines.push({ ok: true, code: 'MINT_AUTHORITY_LIVE', text: 'The issuer can create more of it when people buy, like a bank can.' });
    if (freezeLive) lines.push({ ok: true, code: 'FREEZE_AUTHORITY_LIVE', text: 'The issuer can freeze this, like a bank can.' });
    // Solana coin itself: new coins are issued to stakers over time, so "no one can create more" would not be true.
    if (!mintLive && !freezeLive) lines.push({ ok: true, code: 'NO_ISSUER_POWERS', text: mint === WSOL_MINT ? 'No company can print more of it or freeze it.' : 'No one can create more of it or freeze it.' });
    const liq = Number(pool?.reserve_in_usd);
    if (liq >= THRESHOLDS.liquidityMinUsd) lines.push({ ok: true, code: 'LIQUIDITY_OK', text: 'Plenty of people buy and sell it.' });
    return { mint, tier: 'A', verdict: reasonCodes.length ? 'explained' : 'safe', lines, reasonCodes, source, facts: factsOf(attrs, pool) };
  }

  // ---- Tier B (also: allowlisted but CoinGecko could not confirm it) ----
  // If the pools lookup went unanswered, skip the pool checks rather than blame the coin for "too new" or
  // "not enough trading". It is still refused: for what we did find, or else as CG_UNAVAILABLE.
  const lines: BadgeLine[] = [];
  const reasonCodes: string[] = [];
  const check = (failed: boolean, code: string, good: string, bad: string) => {
    lines.push(line(!failed, code, good, bad));
    if (failed) reasonCodes.push(code);
  };

  const unknownAuth = (v: string | null | undefined) => v !== 'yes' && v !== 'no';
  check(
    mintLive || unknownAuth(attrs.mint_authority), mintLive ? 'MINT_AUTHORITY_LIVE' : 'MINT_AUTHORITY_UNKNOWN',
    'No one can create more of it.',
    mintLive ? 'Someone can still create more of this coin whenever they like.' : "We can't tell who can create more of this coin.",
  );
  check(
    freezeLive || unknownAuth(attrs.freeze_authority), freezeLive ? 'FREEZE_AUTHORITY_LIVE' : 'FREEZE_AUTHORITY_UNKNOWN',
    'No one can freeze it.',
    freezeLive ? 'Someone can freeze this coin in your hands.' : "We can't tell if this coin can be frozen.",
  );
  check(
    !(typeof attrs.gt_score === 'number') || attrs.gt_score < THRESHOLDS.gtScoreMin, 'LOW_TRUST_SCORE',
    'It has a solid track record.',
    "We can't vouch for this one. It has a weak track record.",
  );
  const top10 = Number(attrs.holders?.distribution_percentage?.top_10);
  if (Number.isFinite(top10) && attrs.holders?.distribution_percentage?.top_10 != null) {
    check(top10 > THRESHOLDS.top10MaxPct, 'TOP10_OVER_50', 'Many different people hold it.', `A few people own almost all of it: the top 10 wallets hold ${top10Words(top10)}%.`);
  } else {
    check(true, 'HOLDERS_UNKNOWN', '', "We can't see who holds this coin.");
  }
  const holders = attrs.holders?.count;
  if (typeof holders === 'number') {
    check(holders < THRESHOLDS.holdersMin, 'FEW_HOLDERS', 'Lots of people hold it.', `Hardly anyone holds this coin: only ${holders.toLocaleString('en-GB')} ${holders === 1 ? 'wallet' : 'wallets'}.`);
  }
  const copycat = ALL_PICKS.some((p) => p.mint !== mint && p.symbol.toLowerCase() === (attrs.symbol ?? '').toLowerCase());
  if (copycat) check(true, 'LOOKALIKE_OF_LISTED_COIN', '', 'It has the same name as a real coin, but it is a copy.');
  if (!poolsUnanswered) {
    const created = pool?.pool_created_at ? Date.parse(pool.pool_created_at) : NaN;
    const ageH = (Date.now() - created) / 3_600_000;
    check(!(ageH >= THRESHOLDS.poolMinAgeHours), 'POOL_TOO_NEW', 'It has been trading for a while.', 'It only started trading a few days ago.');
    const liq = Number(pool?.reserve_in_usd);
    check(!(liq >= THRESHOLDS.liquidityMinUsd), 'LOW_LIQUIDITY', 'Plenty of people buy and sell it.', 'Not enough people buy and sell it.');
  }
  const hasPrice = Number(pool?.token_price_usd) > 0;
  // A pool price only means CoinGecko sees it trade; "lists it" needs a CoinGecko coin page.
  // With no coin page and no pools answer we can't tell, so the check is skipped (the coin is refused below anyway).
  if (attrs.coingecko_coin_id || !poolsUnanswered) {
    check(
      !attrs.coingecko_coin_id && !hasPrice, 'NOT_ON_COINGECKO',
      attrs.coingecko_coin_id ? 'CoinGecko lists it.' : 'CoinGecko tracks its trades.',
      'It looks like a copy of a real coin. CoinGecko has no listing for it.',
    );
  }

  if (!risk) {
    check(true, 'MINT_UNREADABLE', '', "We couldn't read this coin's rules on Solana.");
  } else {
    for (const code of risk.codes) check(true, code, '', MINT_RISK_TEXT[code]);
    if (!risk.codes.length) lines.push({ ok: true, code: 'NO_HIDDEN_RULES', text: 'No one can take it back or block it from moving.' });
  }

  // Nothing found against it, but the pool checks never ran: refuse as "couldn't check", never pass.
  if (poolsUnanswered && !reasonCodes.length) return unavailable();

  const name = (attrs.name ?? attrs.symbol ?? '').trim().slice(0, 40);
  const pick: Pick | undefined = risk ? {
    id: mint, label: name || 'The coin you pasted', symbol: (attrs.symbol ?? '').trim().slice(0, 12), mint,
    decimals: risk.decimals, tokenProgram: risk.tokenProgram, tier: 'B', shelf: 'other',
  } : undefined;

  return { mint, tier: 'B', verdict: reasonCodes.length ? 'refused' : 'safe', lines, reasonCodes, source, facts: factsOf(attrs, pool), pick };
}
