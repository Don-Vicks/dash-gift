import { describe, expect, it } from 'vitest';
import { keypairFromSeed, whatsappShareUrl } from '@/lib/client/gift';
import { giftLink, shareText } from '@/lib/client/links';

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
