import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Keypair, PublicKey } from '@solana/web3.js';
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import { clearCache } from '@/lib/coingecko/client';
import { getBadge } from '@/lib/coingecko/badge';
import { mintRiskFromAccount, type MintRisk } from '@/lib/solana/mint-risk';
import { PRESETS } from '@/lib/solana/constants';

const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const AAPLX = PRESETS.find((p) => p.id === 'aaplx')!.mint;

// A long-standing community coin, shaped like CoinGecko's /onchain token info and pools answers.
vi.mock('@/lib/coingecko/tokens', async (orig) => {
  const real = await orig<typeof import('@/lib/coingecko/tokens')>();
  return {
    ...real,
    getTokenInfo: (mint: string) => mint !== BONK ? real.getTokenInfo(mint) : Promise.resolve({
      source: 'fixture', ts: 0,
      data: { data: { attributes: {
        address: BONK, name: 'Bonk', symbol: 'Bonk', gt_score: 90, coingecko_coin_id: 'bonk',
        mint_authority: 'no', freeze_authority: 'no', holders: { count: 900_000, distribution_percentage: { top_10: '30' } },
      } } },
    }),
    getTokenPools: (mint: string) => mint !== BONK ? real.getTokenPools(mint) : Promise.resolve({
      source: 'fixture', ts: 0,
      data: { data: [{ attributes: { address: 'pool', pool_created_at: '2023-01-01T00:00:00Z', token_price_usd: '0.00002', reserve_in_usd: '5000000' } }] },
    }),
  };
});

type Ext = [type: number, data: Buffer];
/** A mint account: classic SPL (no extensions) or Token-2022 with the given TLV extensions. */
function mintAccount(decimals: number, exts?: Ext[]) {
  const owner = exts ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
  const base = Buffer.alloc(exts ? 166 : 82);
  base[44] = decimals; base[45] = 1;
  if (exts) base[165] = 1; // AccountType::Mint
  const tlv = (exts ?? []).map(([t, d]) => { const h = Buffer.alloc(4); h.writeUInt16LE(t, 0); h.writeUInt16LE(d.length, 2); return Buffer.concat([h, d]); });
  return { data: Buffer.concat([base, ...tlv]), owner, lamports: 1, executable: false, rentEpoch: 0 };
}
const key = () => Keypair.generate().publicKey.toBuffer();
const PERMANENT_DELEGATE: Ext = [12, key()];
const PAUSABLE: Ext = [26, Buffer.concat([key(), Buffer.from([0])])];
const HOOK_NONE: Ext = [14, Buffer.concat([key(), Buffer.alloc(32)])];
const HOOK_SET: Ext = [14, Buffer.concat([key(), key()])];
const fee = (bps: number): Ext => {
  const d = Buffer.alloc(108); key().copy(d, 0); key().copy(d, 32);
  d.writeUInt16LE(bps, 88); d.writeUInt16LE(bps, 106);
  return [1, d];
};
const risk = (decimals: number, exts?: Ext[]): MintRisk => mintRiskFromAccount(Keypair.generate().publicKey, mintAccount(decimals, exts));
const reader = (r: MintRisk) => async () => r;

beforeEach(() => {
  delete process.env.COINGECKO_API_KEY;
  process.env.COINGECKO_OFFLINE = '1';
  clearCache();
});

describe('mint risk from the mint account', () => {
  it('classic SPL mints have no Token-2022 powers', () => {
    expect(risk(5)).toEqual({ decimals: 5, tokenProgram: 'spl', codes: [] });
  });

  it('reads permanent delegate, pause, hook with a program, fee above 0', () => {
    expect(risk(8, [PERMANENT_DELEGATE, PAUSABLE, HOOK_SET, fee(50)]).codes)
      .toEqual(['PERMANENT_DELEGATE', 'TRANSFER_HOOK', 'PAUSABLE', 'TRANSFER_FEE']);
  });

  it('an empty hook and a 0 fee are not risks', () => {
    expect(risk(6, [HOOK_NONE, fee(0)]).codes).toEqual([]);
  });

  it('non-transferable and frozen-by-default', () => {
    expect(risk(6, [[9, Buffer.alloc(0)], [6, Buffer.from([2])]]).codes).toEqual(['NON_TRANSFERABLE', 'DEFAULT_FROZEN']);
    expect(risk(6, [[6, Buffer.from([1])]]).codes).toEqual([]);
  });

  it('refuses an account that is not a token mint', () => {
    expect(() => mintRiskFromAccount(Keypair.generate().publicKey, { ...mintAccount(6), owner: PublicKey.default })).toThrow(/not a token mint/);
  });
});

describe('badge with mint risk', () => {
  it('a pasted community coin passes with its CoinGecko name, symbol and on-chain decimals', async () => {
    const b = await getBadge(BONK, { readMint: reader(risk(5)) });
    expect(b.tier).toBe('B');
    expect(b.verdict).toBe('safe');
    expect(b.pick).toMatchObject({ id: BONK, mint: BONK, label: 'Bonk', symbol: 'Bonk', decimals: 5, tokenProgram: 'spl', tier: 'B', shelf: 'other' });
  });

  it('Tier B refuses a Token-2022 coin someone can take back, in plain words', async () => {
    const b = await getBadge(BONK, { readMint: reader(risk(5, [PERMANENT_DELEGATE])) });
    expect(b.verdict).toBe('refused');
    expect(b.reasonCodes).toEqual(['PERMANENT_DELEGATE']);
    expect(b.lines.find((l) => l.code === 'PERMANENT_DELEGATE')).toMatchObject({ ok: false, text: 'Someone else can take this coin back out of your hands.' });
  });

  it('Tier B refuses when the mint cannot be read (never guesses decimals)', async () => {
    const b = await getBadge(BONK, { readMint: async () => { throw new Error('rpc down'); } });
    expect(b.verdict).toBe('refused');
    expect(b.reasonCodes).toEqual(['MINT_UNREADABLE']);
    expect(b.pick).toBeUndefined();
  });

  it('Tier A AAPLx stays allowed and tells the receiver the issuer can pause it or take it back', async () => {
    const b = await getBadge(AAPLX, { readMint: reader(risk(8, [PERMANENT_DELEGATE, PAUSABLE, HOOK_NONE])) });
    expect(b.tier).toBe('A');
    expect(b.verdict).toBe('explained');
    expect(b.reasonCodes).toEqual(expect.arrayContaining(['PERMANENT_DELEGATE', 'PAUSABLE']));
    expect(b.lines.map((l) => l.text)).toContain('The issuer can pause it or take it back, like a broker can.');
    expect(b.lines.every((l) => l.ok)).toBe(true);
  });
});
