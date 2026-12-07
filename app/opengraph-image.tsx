import { ImageResponse } from 'next/og';
import { Card, SIZE, loadFonts } from './api/og/_lib/card';

export const runtime = 'nodejs';
export const alt = 'Dash: send ₦20,000 of anything as a link';
export const size = SIZE;
export const contentType = 'image/png';

export default async function Image() {
  return new ImageResponse(
    <Card kicker="Send ₦20,000 of" amount="anything" line="as a link, on WhatsApp" foot="Priced live in naira by CoinGecko" />,
    { ...SIZE, fonts: await loadFonts() },
  );
}
