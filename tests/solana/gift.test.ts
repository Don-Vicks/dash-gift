import { describe, expect, it } from 'vitest';
import bs58 from 'bs58';
import { decodeFragment, encodeLink, keypairFromSeed, linkMatches, newSeed, pinKeypair, whatsappShareUrl } from '@/lib/solana/gift';

describe('gift links', () => {
  it('makes 32-byte random seeds', () => {
    const a = newSeed(), b = newSeed();
    expect(a.length).toBe(32);
    expect(bs58.encode(a)).not.toBe(bs58.encode(b));
  });

  it('derives the same key from the same seed', () => {
    const s = newSeed();
    expect(keypairFromSeed(s).publicKey.toBase58()).toBe(keypairFromSeed(s).publicKey.toBase58());
    expect(() => keypairFromSeed(new Uint8Array(31))).toThrow();
  });

  it('encodes /g/<pubkey>#<seed> and round-trips the fragment', () => {
    const s = newSeed();
    const pk = keypairFromSeed(s).publicKey.toBase58();
    const link = encodeLink('https://dash.app/', s);
    expect(link).toBe(`https://dash.app/g/${pk}#${bs58.encode(s)}`);
    expect(encodeLink('https://dash.app', pk, s)).toBe(link);
    expect(() => encodeLink('https://dash.app', keypairFromSeed(newSeed()).publicKey.toBase58(), s)).toThrow();
    const back = decodeFragment(new URL(link).hash)!;
    expect(bs58.encode(back)).toBe(bs58.encode(s));
    expect(linkMatches(pk, back)).toBe(true);
  });

  it('rejects malformed fragments', () => {
    expect(decodeFragment('')).toBeNull();
    expect(decodeFragment('#')).toBeNull();
    expect(decodeFragment('#0OIl')).toBeNull();
    expect(decodeFragment('#' + bs58.encode(new Uint8Array(16)))).toBeNull();
  });

  it('URL-encodes the whole WhatsApp text so # becomes %23', () => {
    const s = newSeed();
    const link = encodeLink('https://dash.app', s);
    const url = whatsappShareUrl('Victor sent you ₦20,000 & a note:', link);
    expect(url.startsWith('https://wa.me/?text=')).toBe(true);
    const q = url.slice('https://wa.me/?text='.length);
    expect(q).not.toContain('#');
    expect(q).toContain('%23' + bs58.encode(s));
    expect(q).not.toContain('&');
    // WhatsApp decodes it back to the exact link, seed intact.
    expect(decodeURIComponent(q).endsWith(link)).toBe(true);
    expect(new URL(url).searchParams.get('text')).toBe(`Victor sent you ₦20,000 & a note: ${link}`);
    expect(whatsappShareUrl(link)).toContain('%23');
  });

  it('PIN keys differ from the plain key and from other PINs', () => {
    const s = newSeed();
    const plain = keypairFromSeed(s).publicKey.toBase58();
    const a = pinKeypair(s, '1234').publicKey.toBase58();
    expect(a).not.toBe(plain);
    expect(pinKeypair(s, '1234').publicKey.toBase58()).toBe(a);
    expect(pinKeypair(s, '1235').publicKey.toBase58()).not.toBe(a);
    expect(() => pinKeypair(s, '12')).toThrow();
  }, 20_000);
});
