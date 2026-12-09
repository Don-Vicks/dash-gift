import { ImageResponse } from 'next/og';
import { Card, SIZE, cleanMessage, cleanText, loadFonts } from '../_lib/card';
import { sprayCard } from '../_lib/amount';
import { sprayCardProps } from '../_lib/spray';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Spray preview: ?e=<envelope>&f=<host>&m=<message>&v=<card version>. The amount and shares left are read from the
 * chain (the envelope's funding) at CoinGecko's naira rate, never from ?n= or ?c=. WhatsApp fetches it once, when the
 * link is pasted.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const host = cleanText(q.get('f'), 24);
  const message = cleanMessage(q.get('m'), 60);
  const data = await sprayCard(q.get('e'));
  return new ImageResponse(
    <Card {...sprayCardProps(data, host, message)} />,
    // Same short cache as the gift card: the shares left change during the party.
    { ...SIZE, fonts: await loadFonts(), headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=60' } },
  );
}
