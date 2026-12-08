// pnpm proof [--all]
// One command for the claims table: typecheck, unit tests, every attack, demo claims (Dollars, SOL, Apple shares;
// --all adds Tesla, Nvidia, S&P 500, both golds and T-bills) and a 3-share Spray. All mainnet *simulations*: no keys,
// no funds, nothing submitted. Writes evidence/<YYYY-MM-DD>/proof.txt (UTC date; proof-<HHMMSS>Z.txt if that exists,
// so committed evidence is never overwritten) with the raw output of every step
// and a PASS/FAIL/SKIP table pointing at the line that proves each row. A failed step is recorded as failed: no reruns.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { PUBLIC_RPCS } from '@/lib/solana/constants';
import { US_MARKET_PICKS, usMarketOpen } from '@/lib/client/picks';
import { findSecretLeak, parseAttackLine, proofFilePath, rpcLabel, stripAnsi, summaryTable, type Row, type Status } from './_proof-format';
import { sleep } from './_common';

const BASE_PICKS = ['usdc', 'sol', 'aaplx'];
const MORE_PICKS = ['tslax', 'nvdax', 'spyx', 'gldx', 'paxg', 'usdy'];

interface Step { label: string; args: string[]; pick?: string; network: boolean }

const picks = process.argv.includes('--all') ? [...BASE_PICKS, ...MORE_PICKS] : BASE_PICKS;
const steps: Step[] = [
  { label: 'pnpm typecheck', args: ['typecheck'], network: false },
  { label: 'pnpm test', args: ['test'], network: false },
  { label: 'pnpm attack all', args: ['attack', 'all'], network: true },
  ...picks.map((p) => ({ label: `pnpm demo-claim --pick ${p}`, args: ['demo-claim', '--pick', p], pick: p, network: true })),
  { label: 'pnpm demo-claim --spray --shares 3', args: ['demo-claim', '--spray', '--shares', '3'], network: true },
];

/** Run `pnpm <args>`, echo its output live, return the output and exit code. */
function run(args: string[]): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    const child = spawn('pnpm', ['--silent', ...args], { env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } });
    let out = '';
    const take = (b: Buffer) => { const s = b.toString(); out += s; process.stdout.write(s); };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    // proof.txt is committed: show this checkout as "." and the home folder as "~", not the local user's paths.
    const local = (t: string) => t.split(process.cwd()).join('.').split(homedir()).join('~');
    child.on('close', (code) => resolve({ code: code ?? 1, out: local(stripAnsi(out)) }));
  });
}

const cmd = (bin: string, ...a: string[]) => { try { return execFileSync(bin, a, { encoding: 'utf8' }).trim(); } catch { return ''; } };
const git = (...a: string[]) => cmd('git', ...a);

async function main() {
  const started = new Date();
  const marketOpen = usMarketOpen(started);
  const body: string[] = [];
  const rows: Array<{ label: string; status: Status; bodyLine: number }> = [];
  const prices: string[] = [];

  for (const [i, s] of steps.entries()) {
    if (s.network && i > 0) await sleep(1500);
    console.log(`\n=== ${s.label} ===`);
    const { code, out } = await run(s.args);
    body.push('', `=== ${s.label} (exit ${code}) ===`);
    const stepLine = body.length;
    const lines = out.replace(/\s+$/, '').split('\n');
    const first = body.length + 1;
    body.push(...lines);

    if (s.args[0] === 'attack') {
      // One row per attack, pointing at its own result line.
      lines.forEach((l, k) => {
        const a = parseAttackLine(l);
        if (a) rows.push({ label: `attack ${a.name}`, status: a.status, bodyLine: first + k });
      });
      if (code !== 0 && !lines.some((l) => parseAttackLine(l)?.status === 'FAIL')) rows.push({ label: 'attack all', status: 'FAIL', bodyLine: stepLine });
      continue;
    }
    let status: Status = code === 0 ? 'PASS' : 'FAIL';
    // xStock pools are thin outside US market hours (README "Known limits"): keep the failure, mark it.
    if (status === 'FAIL' && s.pick && US_MARKET_PICKS.includes(s.pick) && !marketOpen) status = 'FAIL*';
    // The evidence line: the final ✔/✘ result if there is one, else the step header.
    const k = lines.findLastIndex((l) => /Simulated on Solana mainnet|[✔✘]|Test Files|FAILED|error/i.test(l));
    const label = s.pick ? `claim ${s.pick}` : s.args[0] === 'demo-claim' ? 'spray, 3 shares' : s.args[0];
    rows.push({ label, status, bodyLine: s.args[0] === 'typecheck' || k < 0 ? stepLine : first + k });
    const src = lines.find((l) => l.startsWith('USD price:'));
    if (s.pick) prices.push(`  ${s.pick.padEnd(6)} ${src ?? '(no price line: the step failed before pricing)'}`);
  }

  const dirty = git('status', '--porcelain', '--untracked-files=no') ? ' (uncommitted changes)' : '';
  const header = [
    'Dash proof run: every check is a Solana mainnet simulation or a local test. No keys, no funds, nothing submitted.',
    `Run at (UTC):  ${started.toISOString()}`,
    `Git commit:    ${git('rev-parse', '--short', 'HEAD') || 'unknown'}${dirty}`,
    `Node / pnpm:   ${process.version} / ${cmd('pnpm', '--version') || '?'}`,
    `Solana RPC:    ${rpcLabel(process.env.SOLANA_RPC_URL, PUBLIC_RPCS)}`,
    `CoinGecko key: ${process.env.COINGECKO_API_KEY ? `yes (${process.env.COINGECKO_PLAN ?? 'plan not set'})` : 'none (keyless: each pick\'s price source is listed below)'}`,
    `US market:     ${marketOpen ? 'open' : 'closed'} at run time`,
    'Price sources (from each demo-claim):',
    ...prices,
    '',
    'Command: pnpm proof' + (process.argv.includes('--all') ? ' --all' : ''),
    'The table at the end gives each check\'s result and the line in this file that shows it.',
  ];
  const offset = header.length;
  const table = summaryTable(rows.map((r): Row => ({ label: r.label, status: r.status, line: offset + r.bodyLine })));
  const notes = rows.some((r) => r.status === 'FAIL*')
    ? ['', '* US market closed at run time: xStock pools are thin, so the claim', '  can miss its floor. It reverts and nothing moves.']
    : [];
  const text = [...header, ...body, '', '=== Summary ===', ...table, ...notes, ''].join('\n');

  const leak = findSecretLeak(text, process.env);
  if (leak) {
    console.error(`\nproof.txt NOT written: the output ${leak}. Unset it or use the public RPC, then run again.`);
    process.exit(3);
  }
  const file = proofFilePath(started, existsSync);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
  console.log(['', ...table, ...notes, '', `Wrote ${file}`].join('\n'));
  process.exit(rows.every((r) => r.status === 'PASS' || r.status === 'SKIP') ? 0 : 1);
}
main().catch((e) => { console.error('proof failed:', e?.message ?? e); process.exit(1); });
