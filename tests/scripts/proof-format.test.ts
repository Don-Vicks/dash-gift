import { describe, expect, it } from 'vitest';
import { briefFailText, briefLine, clip, findSecretLeak, MAX_COLS, parseAttackLine, proofFilePath, rpcLabel, summaryTable } from '@/scripts/_proof-format';

describe('briefLine (pnpm attack --brief)', () => {
  it('fits every attack name and brief in 60 columns', () => {
    const l = briefLine('short-fill', '✔', 'Lighthouse 0x1771 revert, nothing moved');
    expect(l).toBe('✔ short-fill      Lighthouse 0x1771 revert, nothing moved');
    expect([...briefLine('token-account-address', '✔', 'token account refused: BAD_ADDRESS')].length).toBeLessThanOrEqual(MAX_COLS);
  });

  it('cuts a long error with an ellipsis', () => {
    const l = briefLine('fake-preview', '✘', `error: ${'x'.repeat(200)}`);
    expect([...l].length).toBe(MAX_COLS);
    expect(l.endsWith('…')).toBe(true);
    expect(clip('short')).toBe('short');
  });

  it('says why a failed attack failed, not just "failed"', () => {
    expect(briefFailText('token2022-trap', 'token2022-trap: PYUSD … ✘', 'PYUSD → refused [CG_UNAVAILABLE]'))
      .toBe('failed: PYUSD → refused [CG_UNAVAILABLE]');
    expect(briefFailText('short-fill', 'short-fill: expected a Lighthouse revert, got success ✘'))
      .toBe('failed: expected a Lighthouse revert, got success ✘');
  });
});

describe('rpcLabel', () => {
  it('names the public RPCs when SOLANA_RPC_URL is unset', () => {
    expect(rpcLabel(undefined, ['https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com']))
      .toBe('public RPC failover (solana-rpc.publicnode.com, api.mainnet-beta.solana.com)');
  });

  it('keeps only the host of a paid RPC URL, never its key', () => {
    const l = rpcLabel('https://mainnet.helius-rpc.com/?api-key=abc123secret', []);
    expect(l).toContain('mainnet.helius-rpc.com');
    expect(l).not.toContain('abc123secret');
    expect(rpcLabel('https://x.quiknode.pro/tok3nInPath0000/', [])).not.toContain('tok3nInPath0000');
  });
});

describe('findSecretLeak', () => {
  it('passes clean output', () => {
    expect(findSecretLeak('short-fill: reverted ✔', { COINGECKO_API_KEY: 'CG-abcdefgh12', SOLANA_RPC_URL: 'https://api.mainnet-beta.solana.com' })).toBeNull();
  });

  it('catches key markers and secret env values, naming the variable, not the value', () => {
    expect(findSecretLeak('GET https://rpc.example/?api-key=zzz', {})).toMatch(/api-key=/);
    const r = findSecretLeak('error at CG-abcdefgh12', { COINGECKO_API_KEY: 'CG-abcdefgh12' });
    expect(r).toBe('contains the value of COINGECKO_API_KEY');
    expect(findSecretLeak('fetch https://x.quiknode.pro/tok3nInPath0000/ failed', { SOLANA_RPC_URL: 'https://x.quiknode.pro/tok3nInPath0000/' }))
      .toBe('contains the value of SOLANA_RPC_URL');
  });
});

describe('parseAttackLine', () => {
  it('reads pass, fail, skip and error lines', () => {
    expect(parseAttackLine('bad-link: random seed → ab… holds 0 USDC; tampered: true ✔')).toEqual({ name: 'bad-link', status: 'PASS' });
    expect(parseAttackLine('short-fill: expected a Lighthouse revert, got success ✘')).toEqual({ name: 'short-fill', status: 'FAIL' });
    expect(parseAttackLine('rug-token: skipped, @/lib/coingecko/badge not available yet')).toEqual({ name: 'rug-token', status: 'SKIP' });
    expect(parseAttackLine('wrong-pin: error 429 Too Many Requests ✘')).toEqual({ name: 'wrong-pin', status: 'FAIL' });
  });

  it('ignores lines that are not results', () => {
    expect(parseAttackLine('bigint: Failed to load bindings, pure JS will be used (try npm run rebuild?)')).toBeNull();
    expect(parseAttackLine('')).toBeNull();
  });
});

describe('summaryTable', () => {
  it('is 60 columns or fewer and points at proof.txt lines', () => {
    const t = summaryTable([
      { label: 'attack token-account-address', status: 'PASS', line: 123 },
      { label: 'claim aaplx', status: 'FAIL*', line: 4567 },
      { label: 'a'.repeat(80), status: 'SKIP', line: 9 },
    ]);
    for (const l of t) expect([...l].length).toBeLessThanOrEqual(MAX_COLS);
    expect(t[2]).toMatch(/^attack token-account-address\s+PASS\s+L123$/);
    expect(t[3]).toMatch(/FAIL\*\s+L4567$/);
  });
});

describe('proofFilePath (pnpm proof)', () => {
  const at = new Date('2026-12-08T23:14:39.512Z');
  it('writes proof.txt under the UTC date', () => {
    expect(proofFilePath(at, () => false)).toBe('evidence/2026-12-08/proof.txt');
  });
  it('never overwrites a proof.txt already there', () => {
    expect(proofFilePath(at, (f) => f === 'evidence/2026-12-08/proof.txt')).toBe('evidence/2026-12-08/proof-231439Z.txt');
  });
});
