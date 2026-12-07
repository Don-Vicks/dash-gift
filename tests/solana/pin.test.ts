import { describe, expect, it } from 'vitest';
import bs58 from 'bs58';
import { decodeFragment, encodePinLink, keypairFromSeed, newPin, newSeed, pinKeypair, pinKeypairAsync, PIN_RE } from '@/lib/solana/gift';
import { giftLink } from '@/lib/client/links';

describe('PIN-locked links', () => {
  it('async and sync derivation agree; a wrong PIN derives another key', async () => {
    const s = newSeed();
    const a = pinKeypair(s, '4821');
    expect((await pinKeypairAsync(s, '4821')).publicKey.toBase58()).toBe(a.publicKey.toBase58());
    expect((await pinKeypairAsync(s, '4820')).publicKey.toBase58()).not.toBe(a.publicKey.toBase58());
    expect(keypairFromSeed(s).publicKey.toBase58()).not.toBe(a.publicKey.toBase58());
  }, 20_000);

  it('only 4-digit PINs are accepted', async () => {
    const s = newSeed();
    for (const bad of ['123', '12345', 'abcd', '12 4', '']) expect(() => pinKeypair(s, bad)).toThrow();
    await expect(pinKeypairAsync(s, '12a4')).rejects.toThrow();
  });

  it('newPin gives 4 digits', () => {
    for (let i = 0; i < 50; i++) expect(newPin()).toMatch(PIN_RE);
  });

  it('the link carries the PIN pubkey in the path, p=1 in the query and the plain seed in the fragment', () => {
    const s = newSeed();
    const link = encodePinLink('https://dash.app/', s, '0007');
    const u = new URL(link);
    expect(u.pathname).toBe(`/g/${pinKeypair(s, '0007').publicKey.toBase58()}`);
    expect(u.searchParams.get('p')).toBe('1');
    expect(link).not.toContain('0007');
    expect(bs58.encode(decodeFragment(u.hash)!)).toBe(bs58.encode(s));
  });

  it('giftLink keeps p=1 next to the card data and refuses a mismatched pubkey', () => {
    const s = newSeed();
    const pk = pinKeypair(s, '1234').publicKey.toBase58();
    const link = giftLink(pk, s, { from: 'Victor', ngn: 20000 }, 'https://dash.app', '1234');
    const u = new URL(link);
    expect(u.pathname).toBe(`/g/${pk}`);
    expect(u.searchParams.get('p')).toBe('1');
    expect(u.searchParams.get('f')).toBe('Victor');
    expect(u.searchParams.get('n')).toBe('20000');
    expect(() => giftLink(pk, s, {}, 'https://dash.app', '1235')).toThrow();
    expect(new URL(giftLink(keypairFromSeed(s).publicKey.toBase58(), s, {}, 'https://dash.app')).searchParams.has('p')).toBe(false);
  });
});
