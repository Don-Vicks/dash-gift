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
