import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GET as gift } from '@/app/api/og/gift/route';
import { GET as receipt } from '@/app/api/og/receipt/route';
import { GET as demo } from '@/app/api/og/demo/route';
import Site from '@/app/opengraph-image';
import { CG_CREDIT, Card, cleanMessage, cleanText, parseNaira } from '@/app/api/og/_lib/card';

// PNGs land in the OS temp folder (OG_OUT to override) so you can eyeball them.
const OUT = process.env.OG_OUT || join(tmpdir(), 'dash-og');
const u = (p: string) => new Request(`http://localhost${p}`);
async function png(res: Response, name: string) {
  const buf = Buffer.from(await res.arrayBuffer());
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/${name}.png`, buf);
  return buf;
}
function dims(b: Buffer) { return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; }

describe('og cards', () => {
  it('gift card is a 1200x630 PNG under 300 KB', async () => {
    const res = await gift(u('/api/og/gift?k=not-a-key&f=Victor&m=Merry%20Christmas%20Mum&v=2'));
    expect(res.headers.get('content-type')).toBe('image/png');
    const b = await png(res, 'gift');
    expect(dims(b)).toEqual({ w: 1200, h: 630 });
    expect(b.length).toBeLessThan(300_000);
  });
  it('gift card falls back with missing / bad params and truncates long ones', async () => {
    const b1 = await png(await gift(u('/api/og/gift')), 'gift-default');
    const b2 = await png(await gift(u('/api/og/gift?f=' + 'V'.repeat(80) + '&m=' + 'long '.repeat(60) + '&n=abc')), 'gift-long');
    expect(b1.length).toBeLessThan(300_000);
    expect(b2.length).toBeLessThan(300_000);
  });
  it('receipt and site cards render', async () => {
    const b = await png(await receipt(u('/api/og/receipt?w=Mum&n=20000&p=Apple%20shares')), 'receipt');
    expect(dims(b)).toEqual({ w: 1200, h: 630 });
    expect(b.length).toBeLessThan(300_000);
    const s = await png(await Site(), 'site');
    expect(s.length).toBeLessThan(300_000);
  });
  it('demo card is a 1200x630 PNG under 300 KB', async () => {
    const b = await png(await demo(), 'demo');
    expect(dims(b)).toEqual({ w: 1200, h: 630 });
    expect(b.length).toBeLessThan(300_000);
  });
  it('every card carries the exact "Data by CoinGecko API" credit', () => {
    expect(CG_CREDIT).toBe('Data by CoinGecko API');
    const text = (n: unknown): string => {
      if (n == null || typeof n === 'boolean') return '';
      if (typeof n === 'string' || typeof n === 'number') return String(n);
      if (Array.isArray(n)) return n.map(text).join('');
      return text((n as { props?: { children?: unknown } }).props?.children);
    };
    expect(text(Card({ kicker: 'x' }))).toContain('Data by CoinGecko API');
    expect(text(Card({ kicker: 'x', foot: 'Open your gift' }))).toContain('Open your gift · Data by CoinGecko API');
  });
  it('sanitises and caps input', () => {
    expect(cleanText('a‮b\n\nc', 24)).toBe('a b c');
    expect(Array.from(cleanText('x'.repeat(100), 24))).toHaveLength(24);
    expect(cleanText('x'.repeat(100), 80).endsWith('…')).toBe(true);
    expect(parseNaira('20000')).toBe(20000);
    for (const bad of ['', 'abc', '-5', '0', '1e9', '99999999999', undefined]) expect(parseNaira(bad)).toBeUndefined();
  });
});

describe('sender message', () => {
  it('blanks money amounts so a message cannot claim a different gift size', () => {
    expect(cleanMessage('₦500,000 for you!', 80)).toBe('₦… for you!');
    expect(cleanMessage('Here is N50k', 80)).toBe('Here is ₦…');
    expect(cleanMessage('NGN 1,000,000 inside', 80)).toBe('₦… inside');
    expect(cleanMessage('20000 naira for your birthday', 80)).toBe('₦… for your birthday');
    expect(cleanMessage('$300 gift', 80)).toBe('₦… gift');
    expect(cleanMessage('300 dollars', 80)).toBe('₦…');
  });
  it('leaves ordinary words and numbers alone', () => {
    expect(cleanMessage('Happy 30th birthday, Nkem!', 80)).toBe('Happy 30th birthday, Nkem!');
    expect(cleanMessage('See you on Dec 25 at 7pm', 80)).toBe('See you on Dec 25 at 7pm');
    expect(cleanMessage('No 1 fan', 80)).toBe('No 1 fan');
  });
});
