// pnpm attack <short-fill|rug-token|token2022-trap|double-claim|bad-link|wrong-pin|spray-race|spray-forged-funding|holding-empty|stale-price|token-account-address|fake-preview|all> [--brief]
// Each attack runs against Solana mainnet in simulation only. No keys, no funds; nothing is submitted.
// (spray-forged-funding is offline: it replays txs through a stub connection, no RPC.)
import { Keypair, PublicKey } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from '@solana/spl-token';
import bs58 from 'bs58';
import { DEMO_FAKES, GIFT_SOL_LAMPORTS, PRESETS, SHOWCASE_GIFT_PUBKEY, SIM_STANDIN_WALLET, USDC_MINT } from '@/lib/solana/constants';
import { cardAmount, clearCardAmountCache, nairaFromUsdc } from '@/app/api/og/_lib/amount';
import { getNairaRates } from '@/lib/coingecko/rates';
import { encodePinLink, keypairFromSeed, linkMatches, newSeed, pinKeypair } from '@/lib/solana/gift';
import { getConnection } from '@/lib/solana/rpc';
import { getGiftState } from '@/lib/solana/state';
import { buildHoldingSend, planCashOut } from '@/lib/solana/holding';
import { getQuoteForPick } from '@/lib/solana/picks';
import { clearCache } from '@/lib/coingecko/client';
import { buildSprayMemo, envelopeKeypair, sharePubkeys } from '@/lib/solana/spray';
import { getSprayView } from '@/lib/solana/spray-state';
import { fundingResponses, junkResponse, stubSprayConnection, withSigs } from '@/lib/solana/spray-stub';
import { arg, ClaimError, resolvePickOrExit, runClaimSim, sleep } from './_common';
import { briefFailText, briefLine } from './_proof-format';

/**
 * `line`: the full evidence line (default, and in proof.txt). `brief`: what the attack shows, for `--brief` (video).
 * `why`: on a failure, the short reason `--brief` prints (defaults to the start of `line`).
 */
type Result = { pass: boolean; skipped?: boolean; line: string; brief?: string; why?: string };

async function shortFill(): Promise<Result> {
  const pick = resolvePickOrExit(arg('pick', 'aaplx')!);
  const r = await runClaimSim(pick, 14_200_000n, { floorBump: 1.05 });
  const lh = (r.sim.logs ?? []).filter((l) => /L2TExM|0x1771|failed/i.test(l)).slice(-1)[0] ?? '';
  if (!r.sim.ok && r.sim.code === 'PRICE_MOVED') {
    return { pass: true, brief: 'Lighthouse 0x1771 revert, nothing moved', line: `short-fill: floor set to CoinGecko promise +5% (${r.built.floorRaw} raw ${pick.symbol}) → simulation reverted by Lighthouse 0x1771 (PRICE_MOVED), nothing moved ✔  [${lh.trim()}]` };
  }
  return { pass: false, line: `short-fill: expected a Lighthouse revert, got ${r.sim.ok ? 'success' : `${r.sim.code}: ${r.sim.err}`} ✘` };
}

async function doubleClaim(): Promise<Result> {
  // Public RPC simulation can't chain state, so the second claim can't be simulated on top of the first. Two checks:
  // 1. Claim #1 empties the gift: simulate a full claim of the showcase gift and read its post-state (needs a real
  //    funded gift: NEXT_PUBLIC_SHOWCASE_GIFT; the stand-in wallet keeps its USDC account, so it can't show this).
  // 2. An emptied key is refused: the builder (EMPTY_GIFT) and, if a client skipped that, the chain itself.
  let first = '';
  let firstOk = true;
  if (SHOWCASE_GIFT_PUBKEY) {
    try {
      // usdcRaw is ignored for a real gift: the builder claims the whole gift so its USDC account can close.
      const one = await runClaimSim(resolvePickOrExit('usdc'), 1n, { giftPubkey: SHOWCASE_GIFT_PUBKEY });
      firstOk = one.sim.ok && one.sim.giftPostLamports === 0 && one.sim.giftPostUsdcRaw === 0n;
      first = one.sim.ok
        ? `claim #1 of the showcase gift leaves it empty (simulated post-state: ${one.sim.giftPostLamports} lamports, ${one.sim.giftPostUsdcRaw} USDC) ${firstOk ? '✔' : '✘'}`
        : `claim #1 of the showcase gift → ${one.sim.code} (${String(one.sim.err).slice(0, 60)}) ✘`;
    } catch (e) {
      if (!(e instanceof ClaimError && e.code === 'EMPTY_GIFT')) throw e;
      first = 'post-state check skipped (the showcase gift is already empty)';
    }
    await sleep(500);
  } else {
    first = 'post-state check skipped (stand-in wallet; set NEXT_PUBLIC_SHOWCASE_GIFT)';
  }
  const empty = Keypair.generate().publicKey.toBase58(); // an emptied gift key holds nothing, like this fresh one
  const pick = resolvePickOrExit('aaplx');
  let pre = '';
  try {
    await runClaimSim(pick, 14_200_000n, { giftPubkey: empty });
    pre = 'builder accepted an empty gift';
  } catch (e) {
    pre = e instanceof ClaimError && e.code === 'EMPTY_GIFT' ? 'builder refused: EMPTY_GIFT' : `builder error ${(e as Error).message}`;
  }
  await sleep(500);
  // Even if a client skipped that check, the chain refuses: simulate the full claim from the empty key.
  const r = await runClaimSim(pick, 14_200_000n, { giftPubkey: empty, skipGiftCheck: true });
  const pass = firstOk && pre.endsWith('EMPTY_GIFT') && !r.sim.ok && r.sim.code === 'EMPTY_GIFT';
  return { pass, brief: 'emptied gift refused: EMPTY_GIFT', line: `double-claim: ${first}; a claim from an emptied key → ${pre}; mainnet simulation → ${r.sim.ok ? 'success' : `${r.sim.code} (${String(r.sim.err).slice(0, 60)})`} ${pass ? '✔' : '✘'}` };
}

async function badLink(): Promise<Result> {
  const conn = getConnection();
  // 1. A random seed (a guessed or tampered link) derives a key with no funds.
  const seed = newSeed();
  const kp = keypairFromSeed(seed);
  const s = await getGiftState(conn, kp.publicKey.toBase58());
  // 2. One changed character in a real link's fragment derives another key than the one in the path.
  const real = newSeed();
  const realPk = keypairFromSeed(real).publicKey.toBase58();
  const frag = bs58.encode(real);
  const tampered = bs58.decode(frag.slice(0, -1) + (frag.endsWith('1') ? '2' : '1'));
  const mismatch = tampered.length !== 32 || !linkMatches(realPk, tampered);
  const pass = s.usdcRaw === 0n && s.lamports === 0 && mismatch;
  return { pass, brief: 'random or tampered link opens no gift', line: `bad-link: random seed → ${kp.publicKey.toBase58().slice(0, 8)}… holds ${s.usdcRaw} USDC, ${s.lamports} lamports; tampered fragment derives a different key: ${mismatch} ${pass ? '✔' : '✘'}` };
}

async function wrongPin(): Promise<Result> {
  // A PIN-locked link was forwarded without its PIN. The thief has the seed and the path pubkey but guesses the PIN.
  // The right PIN derives the path key; a wrong PIN (or no PIN) derives an unrelated key that holds nothing.
  // Known limit: 10,000 PINs can be tried offline in minutes (see lib/solana/gift.ts); the PIN buys time, not secrecy.
  const conn = getConnection();
  const seed = newSeed();
  const link = encodePinLink('https://dashgift.vercel.app', seed, '4821');
  const pathPk = new URL(link).pathname.split('/').pop()!;
  const rightOk = pinKeypair(seed, '4821').publicKey.toBase58() === pathPk;
  const wrong = pinKeypair(seed, '4822').publicKey.toBase58();
  const noPin = keypairFromSeed(seed).publicKey.toBase58();
  const s = await getGiftState(conn, wrong);
  const pick = resolvePickOrExit('usdc');
  let pre = '';
  try {
    await runClaimSim(pick, 14_200_000n, { giftPubkey: wrong });
    pre = 'builder accepted the wrong-PIN key';
  } catch (e) {
    pre = e instanceof ClaimError && e.code === 'EMPTY_GIFT' ? 'builder refused: EMPTY_GIFT' : `builder error ${(e as Error).message}`;
  }
  const pass = rightOk && wrong !== pathPk && noPin !== pathPk && s.usdcRaw === 0n && s.lamports === 0 && pre.endsWith('EMPTY_GIFT');
  return {
    pass,
    brief: 'wrong PIN opens an empty key',
    line: `wrong-pin: right PIN derives the path key: ${rightOk}; wrong PIN → ${wrong.slice(0, 8)}… holds ${s.usdcRaw} USDC, ${s.lamports} lamports; claim with it → ${pre}; seed without PIN ≠ path key: ${noPin !== pathPk} ${pass ? '✔' : '✘'}`,
  };
}

async function rugToken(): Promise<Result> {
  let getBadge: ((mint: string) => Promise<{ verdict: string; tier: string; reasonCodes: string[] }>) | undefined;
  try {
    ({ getBadge } = await import('@/lib/coingecko/badge'));
  } catch {
    return { pass: true, skipped: true, brief: 'skipped, badge module missing', line: 'rug-token: skipped, @/lib/coingecko/badge not available yet' };
  }
  const fake = await getBadge!(DEMO_FAKES.fakePaxg);
  const usdc = await getBadge!(USDC_MINT);
  const aaplx = await getBadge!(PRESETS.find((p) => p.id === 'aaplx')!.mint);
  const pass = fake.verdict === 'refused' && usdc.verdict !== 'refused' && aaplx.verdict !== 'refused';
  return {
    pass,
    brief: 'fake PAXG refused; USDC, AAPLx allowed',
    line: `rug-token: fake PAXG → ${fake.verdict} [${fake.reasonCodes.join(', ')}]; USDC → ${usdc.verdict} (Tier ${usdc.tier}); AAPLx → ${aaplx.verdict} (Tier ${aaplx.tier}) ${pass ? '✔' : '✘'}`,
  };
}

async function token2022Trap(): Promise<Result> {
  // A real, liquid Token-2022 coin that is not on our allowlist and whose issuer keeps a permanent delegate
  // (PayPal USD: it can move coins out of any wallet). Pasted, the badge must refuse it; AAPLx (allowlisted,
  // same powers plus pause) stays allowed with the plain issuer line. Read-only mainnet reads, nothing is built.
  const PYUSD = '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo';
  const { getBadge } = await import('@/lib/coingecko/badge');
  const { readMintRisk } = await import('@/lib/solana/mint-risk');
  const chain = await readMintRisk(getConnection(), PYUSD);
  await sleep(500);
  // PYUSD has no saved fixture, so a keyless CoinGecko 429 (likely right after rug-token in `all`) or a failed mint read
  // leaves the badge without the take-back reason (CG_UNAVAILABLE, TOKEN_NOT_FOUND, MINT_UNREADABLE). Ask again,
  // up to three times over 75 s (the keyless limit is counted per minute) before judging. A live answer that still
  // lacks PERMANENT_DELEGATE fails the attack.
  let trap = await getBadge(PYUSD);
  for (const wait of [15_000, 30_000, 30_000]) {
    if (trap.reasonCodes.includes('PERMANENT_DELEGATE')) break;
    await sleep(wait);
    trap = await getBadge(PYUSD);
  }
  await sleep(500);
  const aaplx = await getBadge(PRESETS.find((p) => p.id === 'aaplx')!.mint);
  const issuerLine = aaplx.lines.find((l) => l.code === 'ISSUER_CAN_TAKE_BACK')?.text;
  const pass = chain.codes.includes('PERMANENT_DELEGATE') && trap.verdict === 'refused' && trap.reasonCodes.includes('PERMANENT_DELEGATE')
    && aaplx.verdict !== 'refused' && Boolean(issuerLine);
  return {
    pass,
    brief: 'PYUSD refused: maker can take it back',
    why: `PYUSD → ${trap.verdict} [${trap.reasonCodes.join(', ')}]`,
    line: `token2022-trap: PYUSD (not allowlisted) on chain [${chain.codes.join(', ')}] → ${trap.verdict} [${trap.reasonCodes.join(', ')}]; AAPLx → ${aaplx.verdict} (Tier ${aaplx.tier}): "${issuerLine ?? 'no issuer line'}" ${pass ? '✔' : '✘'}`,
  };
}

async function sprayRace(): Promise<Result> {
  // Two guests race for share i: the loser's share is now empty. Model the taken share with a derived share key that holds
  // nothing: the builder refuses it (EMPTY_GIFT) and so does the chain. Moving on to the next funded share is the guest
  // page's job (pickFundedShare, a random untried funded share, unit-tested in tests/solana/spray.test.ts); simulation can't fund a share to retry.
  const seed = newSeed();
  const shares = sharePubkeys(seed, 3);
  const pick = resolvePickOrExit('usdc');
  let pre = '';
  try {
    await runClaimSim(pick, 1_000_000n, { giftPubkey: shares[0], extraMemo: buildSprayMemo(envelopeKeypair(seed).publicKey.toBase58(), 0, 'Late') });
    pre = 'builder accepted an emptied share';
  } catch (e) {
    pre = e instanceof ClaimError && e.code === 'EMPTY_GIFT' ? 'builder refused: EMPTY_GIFT' : `builder error ${(e as Error).message}`;
  }
  await sleep(500);
  const r = await runClaimSim(pick, 1_000_000n, { giftPubkey: shares[0], skipGiftCheck: true });
  const pass = pre.endsWith('EMPTY_GIFT') && !r.sim.ok && r.sim.code === 'EMPTY_GIFT';
  return { pass, brief: 'taken share refused: EMPTY_GIFT', line: `spray-race: a taken share (modelled as an empty derived share key) → ${pre}; mainnet simulation → ${r.sim.ok ? 'success' : r.sim.code}; next-share pick: unit tests ${pass ? '✔' : '✘'}` };
}

async function sprayForgedFunding(): Promise<Result> {
  // Anyone can send a tx that names a Spray's envelope. Replay two cases through the Spray reader with a stub connection
  // (offline, no RPC): (1) a real 10-share funding, then a funding tx from another wallet with its own share keys;
  // (2) a real 3-share funding, then 25 newer junk txs naming the envelope (the old reader looked at the newest 20 only).
  const shares = (seed: Uint8Array, n: number) => sharePubkeys(seed, n).map((pubkey) => ({ pubkey, usdcRaw: 1_000_000n }));
  const seedA = newSeed();
  const envA = envelopeKeypair(seedA).publicKey;
  const sender = Keypair.generate().publicKey;
  const forged = stubSprayConnection({ txs: withSigs([
    ...fundingResponses({ sender, envelope: envA, shares: shares(seedA, 10), blockTime: 1_000 }),
    ...fundingResponses({ sender: Keypair.generate().publicKey, envelope: envA, shares: shares(newSeed(), 10), blockTime: 2_000 }),
  ]) });
  const a = await getSprayView(envA.toBase58(), undefined, forged);
  const realKeys = sharePubkeys(seedA, 10);
  const okA = a.found && a.n === 10 && a.sender === sender.toBase58() && a.shares.length === 10 && a.shares.every((s, i) => s.pubkey === realKeys[i]);

  const seedB = newSeed();
  const envB = envelopeKeypair(seedB).publicKey;
  const junkPayer = Keypair.generate().publicKey;
  const junk = stubSprayConnection({ txs: withSigs([
    ...fundingResponses({ sender, envelope: envB, shares: shares(seedB, 3), blockTime: 1_000 }),
    ...Array.from({ length: 25 }, (_, k) => junkResponse({ payer: junkPayer, envelope: envB, blockTime: 2_000 + k })),
  ]) });
  const b = await getSprayView(envB.toBase58(), undefined, junk);
  const okB = b.found && b.n === 3 && b.sender === sender.toBase58();
  const pass = okA && okB;
  return {
    pass,
    brief: 'forged funding ignored',
    why: okA ? `25 junk txs: found=${b.found}, n=${b.n}` : `forged payer: n=${a.n}, sender ${a.sender === sender.toBase58() ? 'kept' : 'changed'}`,
    line: `spray-forged-funding: (offline stub, no RPC) a funding tx from another payer naming this envelope → ignored ${okA ? '✔' : '✘'}; 25 junk txs → real funding still found ${okB ? '✔' : '✘'}`,
  };
}

async function holdingEmpty(): Promise<Result> {
  // A kept link that was already sent on / cashed out (or a guessed key) has nothing to move, in either mode.
  const empty = Keypair.generate().publicKey.toBase58();
  const parts: string[] = [];
  let pass = true;
  for (const mode of ['link', 'exchange'] as const) {
    try {
      await buildHoldingSend({ from: empty, to: Keypair.generate().publicKey.toBase58(), mode });
      pass = false; parts.push(`${mode}: accepted ✘`);
    } catch (e) {
      const ok = e instanceof ClaimError && e.code === 'EMPTY_GIFT';
      pass &&= ok; parts.push(`${mode}: ${ok ? 'refused EMPTY_GIFT ✔' : `${(e as Error).message} ✘`}`);
    }
    await sleep(300);
  }
  // The multi-coin cash-out plan: after every coin tx, the next step leaves sold coins out (skip) and the run ends.
  const plan = planCashOut({ lamports: 0, tokens: [] });
  const done = plan.steps === 0 && !plan.final;
  pass &&= done;
  parts.push(`exchange plan after the last step: ${done ? '0 txs left ✔' : `${plan.steps} left ✘`}`);
  return { pass, brief: 'empty kept link sends nothing', line: `holding-empty: empty kept link → ${parts.join('; ')}` };
}

async function stalePrice(): Promise<Result> {
  // CoinGecko down (rate limit, outage): the price module falls back to its saved 7 Dec snapshot. A real claim must
  // refuse that rather than set its floor and memo from an old price. Runs in this process, offline, no RPC.
  const prev = process.env.COINGECKO_OFFLINE;
  process.env.COINGECKO_OFFLINE = '1';
  clearCache();
  const parts: string[] = [];
  let pass = true;
  try {
    for (const id of ['aaplx', 'sol']) {
      const pick = resolvePickOrExit(id);
      try {
        const q = await getQuoteForPick(pick, { requireLive: true });
        pass = false; parts.push(`${id}: accepted a ${q.source} price ✘`);
      } catch (e) {
        const ok = e instanceof ClaimError && e.code === 'PRICE_STALE';
        pass &&= ok; parts.push(`${id}: ${ok ? 'refused PRICE_STALE ✔' : `${(e as Error).message} ✘`}`);
      }
    }
    const demo = await getQuoteForPick(resolvePickOrExit('aaplx'));
    const demoOk = demo.source === 'fixture' && demo.priceUsd > 0;
    pass &&= demoOk;
    parts.push(`demo (stand-in) still prices from the saved snapshot ${demoOk ? '✔' : '✘'}`);
  } finally {
    if (prev === undefined) delete process.env.COINGECKO_OFFLINE; else process.env.COINGECKO_OFFLINE = prev;
    clearCache();
  }
  return { pass, brief: 'old price refused: PRICE_STALE', line: `stale-price: CoinGecko unreachable, saved price only → ${parts.join('; ')}` };
}

async function tokenAccountAddress(): Promise<Result> {
  // Someone pastes an exchange's USDC token account (or a program) instead of its wallet address. The claim would
  // create a USDC account owned by that address, which nobody can sign for, and Lighthouse would still pass: the money
  // would be stuck for good. The builders refuse before building. Target: a real, funded mainnet USDC token account.
  const usdcAccount = getAssociatedTokenAddressSync(new PublicKey(USDC_MINT), new PublicKey(SIM_STANDIN_WALLET), true).toBase58();
  const cases: Array<[string, () => Promise<unknown>]> = [
    ['claim USDC → USDC token account', () => runClaimSim(resolvePickOrExit('usdc'), 1_000_000n, { receiver: usdcAccount })],
    ['claim SOL → USDC token account', () => runClaimSim(resolvePickOrExit('sol'), 1_000_000n, { receiver: usdcAccount })],
    ['claim USDC → Token program', () => runClaimSim(resolvePickOrExit('usdc'), 1_000_000n, { receiver: TOKEN_PROGRAM_ID.toBase58() })],
    ['cash out → USDC token account', () => buildHoldingSend({ from: Keypair.generate().publicKey.toBase58(), to: usdcAccount, mode: 'exchange' })],
  ];
  const parts: string[] = [];
  let pass = true;
  for (const [label, run] of cases) {
    try {
      await run();
      pass = false; parts.push(`${label}: accepted ✘`);
    } catch (e) {
      const ok = e instanceof ClaimError && e.code === 'BAD_ADDRESS';
      pass &&= ok; parts.push(`${label}: ${ok ? 'refused BAD_ADDRESS ✔' : `${(e as Error).message} ✘`}`);
    }
    await sleep(400);
  }
  // Control: an ordinary, funded wallet must still pass the address check. From an empty link the builder then
  // stops at EMPTY_GIFT, which it only reaches once the address was accepted. (Without this, a check that refused
  // every address would also pass.)
  try {
    await buildHoldingSend({ from: Keypair.generate().publicKey.toBase58(), to: SIM_STANDIN_WALLET, mode: 'exchange' });
    pass = false; parts.push('control, cash out → ordinary wallet: built from an empty link ✘');
  } catch (e) {
    const ok = e instanceof ClaimError && e.code === 'EMPTY_GIFT';
    pass &&= ok; parts.push(`control, cash out → ordinary wallet: ${ok ? 'address accepted ✔' : `${(e as Error).message} ✘`}`);
  }
  return { pass, brief: 'token account refused: BAD_ADDRESS', line: `token-account-address: ${usdcAccount.slice(0, 8)}… is a USDC token account → ${parts.join('; ')}` };
}

async function fakePreview(): Promise<Result> {
  // Anyone can write dashgift.vercel.app/g/<any wallet>?f=Tunde. The preview must not print a big naira gift for a
  // wallet that is not a Dash gift. Target: the System Program address, whose USDC account holds real dollars.
  const target = '11111111111111111111111111111111';
  const state = await getGiftState(getConnection(), target);
  if (state.usdcRaw <= 0n) return { pass: false, skipped: true, line: `fake-preview: ${target.slice(0, 8)}… holds no USDC today, nothing to fake ✘` };
  const rate = (await getNairaRates()).referenceNgnPerUsd;
  const old = nairaFromUsdc(state.usdcRaw, rate);
  // Feed the chain read we already have, so an RPC failure can't make the check pass by accident.
  clearCardAmountCache();
  const shown = await cardAmount(target, { gift: async () => state, ngnPerUsd: async () => rate });
  // Control: a real-looking gift (₦30,000 of USDC, GIFT_SOL_LAMPORTS of SOL) still shows its amount.
  clearCardAmountCache();
  const realUsdc = BigInt(Math.ceil((30_000 / rate) * 1e6));
  const control = await cardAmount(Keypair.generate().publicKey.toBase58(), { gift: async () => ({ usdcRaw: realUsdc, lamports: GIFT_SOL_LAMPORTS }), ngnPerUsd: async () => rate });
  const pass = shown === undefined && control !== undefined;
  const fmt = (n?: number) => (n === undefined ? 'no amount' : `₦${n.toLocaleString('en-NG')}`);
  return {
    pass,
    brief: 'non-Dash wallet link shows no gift amount',
    line: `fake-preview: /g/${target.slice(0, 8)}… holds ${fmt(old)} of USDC and ${state.lamports} lamports → card shows ${fmt(shown)} ${shown === undefined ? '✔' : '✘'}; control, real gift → ${fmt(control)} ${control !== undefined ? '✔' : '✘'}`,
  };
}

const ATTACKS: Record<string, () => Promise<Result>> = {
  'short-fill': shortFill, 'rug-token': rugToken, 'token2022-trap': token2022Trap, 'double-claim': doubleClaim, 'bad-link': badLink, 'wrong-pin': wrongPin,
  'spray-race': sprayRace, 'spray-forged-funding': sprayForgedFunding, 'holding-empty': holdingEmpty, 'stale-price': stalePrice, 'token-account-address': tokenAccountAddress,
  'fake-preview': fakePreview,
};

async function main() {
  // pnpm attack [name|all] [--brief]: --brief prints one line of 60 columns or fewer per attack (video).
  const brief = process.argv.includes('--brief');
  const which = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'all';
  const names = which === 'all' ? Object.keys(ATTACKS) : [which];
  if (names.some((n) => !ATTACKS[n])) { console.error(`usage: pnpm attack <${Object.keys(ATTACKS).join('|')}|all> [--brief]`); process.exit(2); }
  let failed = 0;
  for (const n of names) {
    try {
      const r = await ATTACKS[n]();
      const mark = r.skipped && r.pass ? '–' : r.pass ? '✔' : '✘';
      // A failed attack's brief would claim what it didn't show: print the reason it failed instead.
      console.log(brief ? briefLine(n, mark, r.pass ? (r.brief ?? 'ok') : briefFailText(n, r.line, r.why)) : r.line);
      if (!r.pass) failed++;
    } catch (e) {
      failed++;
      console.log(brief ? briefLine(n, '✘', `error: ${(e as Error).message}`) : `${n}: error ${(e as Error).message} ✘`);
    }
    await sleep(800);
  }
  process.exit(failed ? 1 : 0);
}
main();
