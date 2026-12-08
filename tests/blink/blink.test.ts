import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AddressLookupTableAccount, Keypair, VersionedTransaction, type Connection } from '@solana/web3.js';
import { TOKEN_2022_PROGRAM_ID } from '@solana/spl-token';

const pk = () => Keypair.generate().publicKey;
const JUP = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
const altAddrs = Array.from({ length: 18 }, () => pk());

// No network: Jupiter and the mint read are mocked.
vi.mock('@/lib/solana/jupiter', async (orig) => ({
  ...(await orig<typeof import('@/lib/solana/jupiter')>()),
  getQuote: vi.fn(async (a: { outputMint: string; amount: bigint }) => ({
    inputMint: 'x', outputMint: a.outputMint, inAmount: a.amount.toString(), outAmount: '1000000', otherAmountThreshold: '1', slippageBps: 100,
    priceImpactPct: '0', routePlan: [{ swapInfo: { ammKey: 'Pool1111111111111111111111111111111111111111', label: 'Whirlpool', inputMint: 'x', outputMint: 'y' }, percent: 100 }],
  })),
  getSwapInstructions: vi.fn(async (a: { userPublicKey: string; destinationTokenAccount: string }) => ({
    setupInstructions: [],
    swapInstruction: {
      programId: JUP,
      accounts: [{ pubkey: a.userPublicKey, isSigner: true, isWritable: true }, { pubkey: a.destinationTokenAccount, isSigner: false, isWritable: true }, ...altAddrs.map((k) => ({ pubkey: k.toBase58(), isSigner: false, isWritable: true }))],
      data: Buffer.alloc(60, 7).toString('base64'),
    },
    cleanupInstruction: null,
    addressLookupTableAddresses: ['ALT'],
  })),
}));
vi.mock('@/lib/solana/floor', async (orig) => ({
  ...(await orig<typeof import('@/lib/solana/floor')>()),
  readMintFacts: vi.fn(async () => ({ programId: TOKEN_2022_PROGRAM_ID, decimals: 8, multiplier: 1, tokenProgram: 'token-2022' })),
}));

import { buildBlinkTx, type BlinkDeps } from '@/lib/blink/build';
import { handleGet, handlePost } from '@/lib/blink/handlers';
import { GET as actionsJson, OPTIONS as actionsJsonOptions } from '@/app/actions.json/route';
import { GET, OPTIONS, POST } from '@/app/api/actions/claim/[pk]/route';
import { SIM_STANDIN_WALLET } from '@/lib/solana/constants';

const usdcAccount = (raw: bigint) => { const d = Buffer.alloc(165); d.writeBigUInt64LE(raw, 64); return { data: d, lamports: 2_039_280 }; };
const deps = (usdcRaw = 10_000_000n): BlinkDeps => ({
  conn: {
    getMultipleAccountsInfo: async () => [usdcAccount(usdcRaw), null],
    getLatestBlockhash: async () => ({ blockhash: pk().toBase58(), lastValidBlockHeight: 1 }),
    getMinimumBalanceForRentExemption: async () => 1_488_440,
  } as unknown as Connection,
  ngnPerUsd: async () => 1500,
  priceUsd: async (p) => (p.id === 'sol' ? 150 : 262.41),
  loadAlts: async () => [new AddressLookupTableAccount({ key: pk(), state: { deactivationSlot: 2n ** 64n - 1n, lastExtendedSlot: 0, lastExtendedSlotStartIndex: 0, addresses: altAddrs } })],
});

const HEADERS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PUT,OPTIONS',
  'access-control-allow-headers': 'Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids',
  'access-control-expose-headers': 'X-Action-Version, X-Blockchain-Ids',
  'x-action-version': '2.4',
  'x-blockchain-ids': 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
};
const expectHeaders = (r: Response) => { for (const [k, v] of Object.entries(HEADERS)) expect(r.headers.get(k)).toBe(v); };
const ctx = (p: string) => ({ params: Promise.resolve({ pk: p }) });

describe('claim blink', () => {
  beforeEach(() => vi.clearAllMocks());

  it('GET returns an action with three buttons and the Actions headers', async () => {
    const r = await GET(new Request('http://x/api/actions/claim/' + SIM_STANDIN_WALLET), ctx(SIM_STANDIN_WALLET));
    expect(r.status).toBe(200);
    expectHeaders(r);
    const b = await r.json();
    expect(b.type).toBe('action');
    expect(b.title).toBe('Open a ₦20,000 Dash');
    expect(b.icon).toMatch(/^https?:\/\/.+\/api\/og\/gift\?/);
    expect(b.links.actions.map((a: { href: string }) => a.href)).toEqual(['usdc', 'aaplx', 'sol'].map((p) => `/api/actions/claim/${SIM_STANDIN_WALLET}?pick=${p}`));
    expect(b.description).toMatch(/your own wallet/);
  });

  it('GET for a non-showcase key is a 4xx { message } with headers', async () => {
    const r = handleGet(pk().toBase58());
    expect(r.status).toBe(404);
    expectHeaders(r);
    expect(typeof (await r.json()).message).toBe('string');
  });

  it('OPTIONS carries the headers', async () => {
    expectHeaders(await OPTIONS());
    expectHeaders(await actionsJsonOptions());
  });

  it('/actions.json has the rules and headers', async () => {
    const r = await actionsJson();
    expectHeaders(r);
    expect((await r.json()).rules).toEqual([
      { pathPattern: '/blink/**', apiPath: '/api/actions/claim/**' },
      { pathPattern: '/api/actions/**', apiPath: '/api/actions/**' },
    ]);
  });

  for (const pick of ['aaplx', 'sol']) {
    it(`builds a v0 ${pick} tx under 1232 bytes with the Lighthouse assertion and blink memo`, async () => {
      const account = pk().toBase58();
      const b = await buildBlinkTx(account, pick, deps());
      expect(b.sizeBytes).toBeLessThanOrEqual(1232);
      const tx = VersionedTransaction.deserialize(Buffer.from(b.txBase64, 'base64'));
      expect(tx.version).toBe(0);
      expect(tx.message.staticAccountKeys[0].toBase58()).toBe(account); // the viewer pays
      const programs = tx.message.compiledInstructions.map((i) => tx.message.staticAccountKeys[i.programIdIndex].toBase58());
      expect(programs).toContain('L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95');
      expect(b.memo).toBe(`dash:blink:v1:${pick}:${b.floorRaw}`);
      expect(b.usdcRaw).toBe(1_333_333n); // ₦2,000 at ₦1,500/$
    });
  }

  it('POST wraps the tx in an ActionPostResponse', async () => {
    const account = pk().toBase58();
    const r = await handlePost(SIM_STANDIN_WALLET, new Request(`http://x/api/actions/claim/${SIM_STANDIN_WALLET}?pick=aaplx`, { method: 'POST', body: JSON.stringify({ account }) }), () => deps());
    expect(r.status).toBe(200);
    expectHeaders(r);
    const b = await r.json();
    expect(b.type).toBe('transaction');
    expect(typeof b.transaction).toBe('string');
    expect(b.message).toMatch(/nothing moves/);
  });

  it('POST errors are { message } with 4xx', async () => {
    const bad = await POST(new Request('http://x/?pick=aaplx', { method: 'POST', body: '{}' }), ctx(SIM_STANDIN_WALLET));
    expect(bad.status).toBe(400);
    expect(typeof (await bad.json()).message).toBe('string');
    const poor = await handlePost(SIM_STANDIN_WALLET, new Request('http://x/?pick=aaplx', { method: 'POST', body: JSON.stringify({ account: pk().toBase58() }) }), () => deps(1n));
    expect(poor.status).toBe(400);
    expect((await poor.json()).message).toMatch(/USDC/);
    const unk = await handlePost(SIM_STANDIN_WALLET, new Request('http://x/?pick=doge', { method: 'POST', body: JSON.stringify({ account: pk().toBase58() }) }), () => deps());
    expect(unk.status).toBe(400);
  });
});
