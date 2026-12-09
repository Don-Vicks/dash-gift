import { describe, expect, it } from 'vitest';
import { keypairFromSeed, whatsappShareUrl } from '@/lib/client/gift';
import { giftLink, shareText } from '@/lib/client/links';
import { sprayShareText, sprayTvText } from '@/lib/client/spray';

describe('wa.me share encoding', () => {
  it('encodes # as %23 so the seed survives', () => {
    const url = whatsappShareUrl('Merry Christmas Mum https://dash.app/g/ABC#SeEd123');
    expect(url.startsWith('https://wa.me/?text=')).toBe(true);
    expect(url).toContain('%23SeEd123');
    expect(url).not.toContain('#');
    expect(decodeURIComponent(url.split('text=')[1])).toBe('Merry Christmas Mum https://dash.app/g/ABC#SeEd123');
  });
  it('a full gift link round-trips through the share URL with the fragment intact', () => {
    const seed = new Uint8Array(32).fill(7);
    const pk = keypairFromSeed(seed).publicKey.toBase58();
    const link = giftLink(pk, seed, { from: 'Victor', message: 'Merry Christmas Mum', ngn: 20000 }, 'https://dash.app');
    expect(link.startsWith(`https://dash.app/g/${pk}?f=Victor&m=Merry+Christmas+Mum&n=20000#`)).toBe(true);
    const url = whatsappShareUrl(shareText(link, { message: 'Merry Christmas Mum', ngn: 20000 }));
    expect(url).not.toContain('#');
    expect(decodeURIComponent(url.split('text=')[1])).toContain(link);
  });
});

describe('shareText', () => {
  const link = 'https://dash.app/g/ABC?f=Victor&n=20000#SeEd123';
  it('names the amount and Dash, and ends with the link so WhatsApp builds the card', () => {
    const t = shareText(link, { message: 'Merry Christmas Mum', ngn: 20000 });
    expect(t).toBe('Merry Christmas Mum. I sent you ₦20,000 on Dash. Open it and choose what to keep it as: dollars, gold, Apple shares (digital) and more. ' + link);
    expect(t.endsWith(link)).toBe(true);
    expect(t).not.toMatch(/for you/);
  });
  it('does not double the full stop after a message that already ends in one', () => {
    expect(shareText(link, { message: 'Happy birthday!', ngn: 5000 }).startsWith('Happy birthday! I sent you ₦5,000 on Dash.')).toBe(true);
  });
  it('works with no message or amount', () => {
    expect(shareText(link, {}).startsWith('I sent you a gift on Dash.')).toBe(true);
  });
  it('says a PIN is coming only for PIN links', () => {
    const pinLink = 'https://dash.app/g/ABC?p=1&f=Victor#SeEd123';
    const t = shareText(pinLink, { ngn: 20000 });
    expect(t).toContain("I'll tell you the 4-digit PIN to open it.");
    expect(t.endsWith(pinLink)).toBe(true);
    expect(shareText(link, { ngn: 20000 })).not.toContain('PIN');
  });
});

describe('sprayShareText', () => {
  const link = 'https://dash.app/s/ENV?f=Victor&m=Happy+40th%2C+Tolu%21&n=50000&c=10#SeEd123';
  it('names the host, the naira total, the shares, and ends with the link', () => {
    const t = sprayShareText(link, { host: 'Victor', message: 'Happy 40th, Tolu!', ngn: 50000, shares: 10 });
    expect(t).toBe(`Victor is spraying ₦50,000 for Happy 40th, Tolu! 10 shares, first come first served. Open it, type your name and catch one: ${link}`);
    expect(t.endsWith(link)).toBe(true);
  });
  it('works without a message, a name or an amount', () => {
    expect(sprayShareText(link, { host: 'Victor', ngn: 50000, shares: 10 }).startsWith('Victor is spraying ₦50,000! 10 shares, first come first served.')).toBe(true);
    expect(sprayShareText(link, { host: '  ', ngn: 50000, shares: 10 }).startsWith('Someone is spraying ₦50,000!')).toBe(true);
    expect(sprayShareText(link, { host: 'Victor', shares: 5 }).startsWith('Victor is spraying at the party! 5 shares')).toBe(true);
    expect(sprayShareText(link, { host: 'Victor', message: 'Tolu at 40', ngn: 1234567.6, shares: 3 }).startsWith('Victor is spraying ₦1,234,568 for Tolu at 40! 3 shares')).toBe(true);
  });
  it('marks demo texts, and the seed survives the wa.me encoding', () => {
    expect(sprayShareText(link, { host: 'Victor', ngn: 50000, shares: 10 }, { demo: true }).startsWith('[Demo] Victor is spraying')).toBe(true);
    expect(sprayTvText('https://dash.app/s/ENV?tv=1#SeEd123')).toBe('Open this on the TV or laptop for the party screen: https://dash.app/s/ENV?tv=1#SeEd123');
    const url = whatsappShareUrl(sprayShareText(link, { host: 'Victor', ngn: 50000, shares: 10 }));
    expect(url).not.toContain('#');
    expect(decodeURIComponent(url.split('text=')[1]).endsWith(link)).toBe(true);
  });
});
