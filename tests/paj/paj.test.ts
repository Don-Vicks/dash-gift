import { afterEach, describe, expect, it, vi } from 'vitest';
import { PublicKey } from '@solana/web3.js';
import { PajError, friendlyPajError, isAccountNumber, isBankCode, listBanks, pajEnabled, registerAccount, toBanks } from '@/lib/paj/client';

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('paj client', () => {
  it('is off with no key and no mock, so the bank option stays hidden', () => {
    vi.stubEnv('PAJ_API_KEY', '');
    vi.stubEnv('PAJ_MOCK', '');
    expect(pajEnabled()).toBe(false);
  });

  it('never runs the mock in production', () => {
    vi.stubEnv('PAJ_API_KEY', '');
    vi.stubEnv('PAJ_MOCK', '1');
    vi.stubEnv('NODE_ENV', 'production');
    expect(pajEnabled()).toBe(false);
  });

  it('reads the bank list in any wrapper, drops blanks and sorts by name', () => {
    expect(toBanks([{ code: '000016', name: 'First Bank' }, { code: '', name: 'x' }, { code: '000014', name: 'Access Bank' }]))
      .toEqual([{ code: '000014', name: 'Access Bank' }, { code: '000016', name: 'First Bank' }]);
    expect(toBanks({ data: [{ code: '100004', name: 'OPay' }] })).toEqual([{ code: '100004', name: 'OPay' }]);
    expect(toBanks({ nope: 1 })).toEqual([]);
  });

  it('checks inputs before calling the bank', () => {
    expect(isAccountNumber('0025635480')).toBe(true);
    expect(isAccountNumber('002563548')).toBe(false);
    expect(isAccountNumber('00256354801')).toBe(false);
    expect(isBankCode('000016')).toBe(true);
    expect(isBankCode('00 16')).toBe(false);
  });

  it('turns Paj errors into plain words', () => {
    expect(friendlyPajError(new PajError(400, 'Account not found')).error).toMatch(/couldn't find that account/);
    expect(friendlyPajError(new PajError(429, 'slow down')).status).toBe(429);
    expect(friendlyPajError(new PajError(500, 'boom')).error).toMatch(/couldn't reach the bank/);
    expect(friendlyPajError(new Error('network')).status).toBe(502);
  });

  it('sends the key in x-api-key and returns the Solana address that pays the account', async () => {
    vi.stubEnv('PAJ_API_KEY', 'test-key');
    const address = '11111111111111111111111111111111';
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ accountName: 'JOHN DOE', accountNumber: '0025635480', bank: 'First Bank', address }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const a = await registerAccount('000016', '0025635480');
    expect(a).toEqual({ accountName: 'JOHN DOE', accountNumber: '0025635480', bank: 'First Bank', address });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.paj.cash/pub/v2/bank-account');
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('test-key');
    expect(JSON.parse(String(init.body))).toEqual({ bankCode: '000016', accountNumber: '0025635480' });
  });

  it('refuses a malformed address from Paj rather than paying to it', async () => {
    vi.stubEnv('PAJ_API_KEY', 'test-key');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ accountName: 'X', address: 'not-an-address!' }), { status: 200 })));
    await expect(registerAccount('000016', '0025635480')).rejects.toThrow();
  });

  it('passes Paj field errors through as one message', async () => {
    vi.stubEnv('PAJ_API_KEY', 'test-key');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ statusCode: 400, message: ['bankCode bad', 'accountNumber bad'] }), { status: 400 })));
    await expect(registerAccount('000016', '0025635480')).rejects.toMatchObject({ status: 400, message: 'bankCode bad, accountNumber bad' });
  });

  it('mock mode (local dev) gives stable fake accounts and banks', async () => {
    vi.stubEnv('PAJ_API_KEY', '');
    vi.stubEnv('PAJ_MOCK', '1');
    vi.stubEnv('NODE_ENV', 'development');
    expect((await listBanks()).length).toBeGreaterThan(3);
    const a = await registerAccount('000016', '0123456789');
    const b = await registerAccount('000016', '0123456789');
    expect(a.address).toBe(b.address);
    expect(() => new PublicKey(a.address)).not.toThrow();
    await expect(registerAccount('000016', '0001234567')).rejects.toMatchObject({ status: 400 });
  });
});
