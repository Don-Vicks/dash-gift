import { ImageResponse } from 'next/og';
import { Card, PNG_HEADERS, SIZE, cleanText, loadFonts, naira, parseNaira } from '../_lib/card';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const from = cleanText(q.get('f'), 24);
  const message = cleanText(q.get('m'), 80);
  const n = parseNaira(q.get('n'));
  return new ImageResponse(
    <Card
      kicker={`${from || 'Someone'} sent you a Dash`}
      amount={n ? naira(n) : undefined}
      line={message ? `“${message}”` : undefined}
      foot="Open your gift · Prices by CoinGecko"
    />,
    { ...SIZE, fonts: await loadFonts(), headers: PNG_HEADERS },
  );
}
