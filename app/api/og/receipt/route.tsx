import { ImageResponse } from 'next/og';
import { Card, PNG_HEADERS, SIZE, cleanText, loadFonts, naira, parseNaira } from '../_lib/card';

export const runtime = 'nodejs';

/** Thank-you receipt: ?w=Mum&n=20000&p=Apple%20shares */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const who = cleanText(q.get('w'), 24) || 'I';
  const n = parseNaira(q.get('n'));
  const pick = cleanText(q.get('p'), 30);
  return new ImageResponse(
    <Card
      kicker={`${who} got`}
      amount={n ? naira(n) : undefined}
      line={pick ? `of ${pick}` : 'a Dash, opened'}
      foot="Priced live by CoinGecko"
    />,
    { ...SIZE, fonts: await loadFonts(), headers: PNG_HEADERS },
  );
}
