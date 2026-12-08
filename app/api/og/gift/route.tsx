import { ImageResponse } from 'next/og';
import { Card, SIZE, cleanMessage, cleanText, loadFonts, naira } from '../_lib/card';
import { cardAmount } from '../_lib/amount';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Gift preview: ?k=<gift key>&f=<first name>&m=<message>. The amount is read from the chain, never from the link. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const from = cleanText(q.get('f'), 24);
  const message = cleanMessage(q.get('m'), 80);
  const n = await cardAmount(q.get('k'));
  return new ImageResponse(
    n ? (
      <Card
        kicker={`${from || 'Your friend'} sent you a Dash`}
        amount={naira(n)}
        line={message ? `“${message}”` : undefined}
        foot="Open your gift · Prices by CoinGecko"
      />
    ) : (
      <Card kicker="You've been sent a Dash" line={message ? `“${message}”` : 'Tap to open your gift'} foot="Prices by CoinGecko" />
    ),
    // Short cache: the amount is live (a claimed gift turns generic). WhatsApp fetches the card once anyway.
    { ...SIZE, fonts: await loadFonts(), headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=60' } },
  );
}
