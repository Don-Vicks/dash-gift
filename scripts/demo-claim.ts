// pnpm demo-claim --pick aaplx [--usdc 14.2] [--abs]
// pnpm demo-claim --spray [--shares 10] [--pick aaplx]   Spray funding tx(s) + one guest's share claim (with name memo)
// pnpm demo-claim --holding [--exchange]                 "Send it on" from a kept link (USDC) / cash out SOL → USDC
// Builds the real transactions and simulates them on Solana mainnet (sigVerify:false). No keys, no funds.
import { Keypair, PublicKey, type TransactionError } from '@solana/web3.js';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import { mapTxError, programIdsOf } from '@/lib/solana/claim';
import { SIM_STANDIN_WALLET, TX_SIZE_LIMIT, USDC_MINT } from '@/lib/solana/constants';
import { buildHoldingSend, getHolding } from '@/lib/solana/holding';
import { getConnection } from '@/lib/solana/rpc';
import { buildSprayMemo, envelopeKeypair, minShareRaw, sharePubkeys, splitAmounts } from '@/lib/solana/spray';
import { buildSprayFunding } from '@/lib/solana/spray-fund';
import { newSeed } from '@/lib/solana/gift';
import { tokenAmountFromData } from '@/lib/solana/state';
import { arg, demoGift, fmt, receivedUi, resolvePickOrExit, runClaimSim, sleep } from './_common';

async function spray() {
  const conn = getConnection();
  const n = Number(arg('shares', '10'));
  const seed = newSeed();
  const envelope = envelopeKeypair(seed).publicKey.toBase58();
  const shares = sharePubkeys(seed, n);
  const min = minShareRaw(1355.63);
  const amounts = splitAmounts(min * BigInt(n) + 2_000_000n, n, 'lucky', min);
  const sender = SIM_STANDIN_WALLET; // simulation stand-in for the sender's wallet (holds USDC + SOL)
  console.log(`Spray: ${n} lucky shares, envelope ${envelope.slice(0, 6)}…, sender = stand-in wallet (simulation only)`);
  console.log(`Amounts (USDC): ${amounts.map((a) => (Number(a) / 1e6).toFixed(2)).join(', ')}`);
  const f = await buildSprayFunding({ sender, envelope, shares: shares.map((pubkey, i) => ({ pubkey, usdcRaw: amounts[i] })) }, conn);
  let ok = true;
  for (const t of f.txs) {
    await sleep(400);
    const watch = getAssociatedTokenAddressSync(new PublicKey(USDC_MINT), new PublicKey(shares[t.start]), true);
    const sim = await conn.simulateTransaction(t.tx, { sigVerify: false, replaceRecentBlockhash: true, accounts: { encoding: 'base64', addresses: [watch.toBase58()] } });
    const m = mapTxError(sim.value.err as TransactionError | null, programIdsOf(t.tx), sim.value.logs ?? []);
    const got = tokenAmountFromData(sim.value.accounts?.[0] ? Buffer.from(sim.value.accounts[0].data[0], 'base64') : null);
    console.log(`Funding tx ${t.start}..${t.start + t.count - 1}: ${t.size} / ${TX_SIZE_LIMIT} bytes, CU ${sim.value.unitsConsumed} → ${m ? `FAILED ${m.err}` : `ok, share ${t.start} USDC ATA would hold ${got}`}`);
    if (m) { ok = false; console.log((sim.value.logs ?? []).slice(-5).join('\n')); }
  }
  // A guest catches share 0: the normal claim from the share key (stand-in wallet in simulation) + the name memo.
  const pick = resolvePickOrExit(arg('pick', 'aaplx')!);
  await sleep(600);
  const r = await runClaimSim(pick, amounts[0], { extraMemo: buildSprayMemo(envelope, 0, 'Ada') });
  console.log(`Share 0 claim → ${pick.symbol}: ${r.built.sizeBytes} / ${TX_SIZE_LIMIT} bytes, memos "${r.built.memo.slice(0, 24)}…" + "${r.built.extraMemo ?? '(name dropped: size)'}"`);
  console.log(r.sim.ok ? `Simulated on Solana mainnet: Ada would receive ${fmt(receivedUi(r))} ${pick.symbol} ≥ floor ${fmt(r.built.floorUi)} ✔` : `Share claim FAILED ${r.sim.code}: ${r.sim.err}`);
  process.exit(ok && r.sim.ok ? 0 : 1);
}

async function holding() {
  const conn = getConnection();
  const h = await getHolding(SIM_STANDIN_WALLET, conn, { mints: [USDC_MINT] });
  const usdc = h.tokens[0];
  console.log(`Kept link (stand-in wallet, USDC only; moves a nominal 1 USDC): ${usdc ? fmt(usdc.uiAmount) : 0} USDC ≈ ₦${Math.round(usdc?.valueNgn ?? 0).toLocaleString('en-US')} (${h.priceSource})`);
  const to = Keypair.generate().publicKey.toBase58(); // "send it on": a brand-new link key
  const b = await buildHoldingSend({ from: SIM_STANDIN_WALLET, to, mode: 'link' }, { conn, mints: [USDC_MINT], standIn: true });
  const dst = getAssociatedTokenAddressSync(new PublicKey(USDC_MINT), new PublicKey(to), true);
  await sleep(400);
  const sim = await conn.simulateTransaction(b.tx, { sigVerify: false, replaceRecentBlockhash: true, accounts: { encoding: 'base64', addresses: [dst.toBase58()] } });
  const got = tokenAmountFromData(sim.value.accounts?.[0] ? Buffer.from(sim.value.accounts[0].data[0], 'base64') : null);
  const ok = !sim.value.err && got === b.moved[0]?.amountRaw;
  console.log(`Send it on: ${b.sizeBytes} / ${TX_SIZE_LIMIT} bytes, CU ${sim.value.unitsConsumed} → ${sim.value.err ? `FAILED ${JSON.stringify(sim.value.err)}` : `new link would hold ${got} raw USDC`} ${ok ? '✔' : '✘'}`);
  process.exit(ok ? 0 : 1);
}

/** Cash out: SOL in a kept link → Jupiter → USDC straight into an exchange's USDC ATA, Lighthouse floor at CoinGecko's price. */
async function cashOut() {
  const conn = getConnection();
  const exchange = Keypair.generate().publicKey.toBase58(); // stands in for a Yellow Card / Quidax USDC deposit address
  const b = await buildHoldingSend({ from: SIM_STANDIN_WALLET, to: exchange, mode: 'exchange' }, { conn, mints: ['sol'], standIn: true });
  await sleep(400);
  const dst = b.watch!;
  const sim = await conn.simulateTransaction(b.tx, { sigVerify: false, replaceRecentBlockhash: true, accounts: { encoding: 'base64', addresses: [dst.toBase58()] } });
  const m = mapTxError(sim.value.err as TransactionError | null, programIdsOf(b.tx), sim.value.logs ?? []);
  const got = tokenAmountFromData(sim.value.accounts?.[0] ? Buffer.from(sim.value.accounts[0].data[0], 'base64') : null) ?? 0n;
  const ok = !m && got >= (b.swap?.floorUsdcRaw ?? 0n);
  console.log(`Cash out 0.05 SOL → USDC (${b.swap?.route}): ${b.sizeBytes} / ${TX_SIZE_LIMIT} bytes, floor ${b.swap?.floorUsdcRaw} raw USDC`);
  console.log(m ? `FAILED ${m.code}: ${m.err}` : `Simulated on Solana mainnet: exchange address would get ${got} raw USDC ≥ floor ${b.swap?.floorUsdcRaw} ${ok ? '✔' : '✘'}`);
  process.exit(ok ? 0 : 1);
}

async function main() {
  if (process.argv.includes('--spray')) return spray();
  if (process.argv.includes('--holding')) return process.argv.includes('--exchange') ? cashOut() : holding();
  const pick = resolvePickOrExit(arg('pick', 'aaplx')!);
  const usdc = Number(arg('usdc', '14.2'));
  const usdcRaw = BigInt(Math.round(usdc * 1e6));
  const g = demoGift();
  console.log(`Gift: ${g.giftPubkey.slice(0, 6)}… (${g.label})`);
  console.log(`Claim: ${usdc} USDC → ${pick.symbol} into a brand-new keep-in-link key`);

  const r = await runClaimSim(pick, usdcRaw, { mode: process.argv.includes('--abs') ? 'abs' : undefined });
  const b = r.built;
  console.log(`CoinGecko price: $${r.priceUsd} per ${pick.symbol} (source: ${r.priceSource})`);
  console.log(`Route: ${b.route} | Lighthouse ${b.mode} check | ${b.sizeBytes} / ${TX_SIZE_LIMIT} bytes | scaled-UI multiplier ${b.multiplier}`);
  console.log(`Floor: ${b.floorRaw} raw = ${fmt(b.floorUi)} ${pick.symbol} | Jupiter quote: ${b.expectedOutRaw} raw`);
  console.log(`Memo: ${b.memo}`);
  if (!r.sim.ok) {
    console.log(`Simulated on Solana mainnet: FAILED ${r.sim.code}: ${r.sim.err}`);
    console.log((r.sim.logs ?? []).slice(-6).join('\n'));
    process.exit(1);
  }
  const ok = (r.sim.receivedRaw ?? 0n) >= b.floorRaw;
  console.log(`CU used: ${r.sim.unitsConsumed}`);
  console.log(`Simulated on Solana mainnet: you'd receive ${fmt(receivedUi(r))} ${pick.symbol} ≥ floor ${fmt(b.floorUi)} ${ok ? '✔' : '✘'}`);
  process.exit(ok ? 0 : 1);
}
main().catch((e) => { console.error('demo-claim failed:', e?.message ?? e); process.exit(1); });
