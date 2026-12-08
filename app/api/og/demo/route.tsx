import { ImageResponse } from 'next/og';
import { Card, PNG_HEADERS, SIZE, loadFonts, naira } from '../_lib/card';

export const runtime = 'nodejs';

/**
 * WhatsApp preview for /demo. Fixed text, no query params, no chain read: the demo amount never changes.
 * 'Demo' leads the kicker and the foot so the card can't pass for a real gift.
 */
export async function GET() {
  return new ImageResponse(
    <Card kicker="Demo · Victor sent you" amount={naira(20000)} line="“Merry Christmas Mum”" foot="Demo, no money" />,
    { ...SIZE, fonts: await loadFonts(), headers: PNG_HEADERS },
  );
}
