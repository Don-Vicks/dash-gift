// Shared bits for the WhatsApp preview cards (next/og). Nothing here ever sees the URL fragment:
// only the public f / m / n query params reach these routes.
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const OG_VERSION = '2';  // 2 = 'Data by CoinGecko API' foot
/** CoinGecko's required attribution. Every card carries it; images can't hold a link. */
export const CG_CREDIT = 'Data by CoinGecko API';
export const SIZE = { width: 1200, height: 630 } as const;

const C = { bg: '#FBF6EC', fg: '#1B2A22', muted: '#5A665F', green: '#0F6B45', greenDark: '#0B5A39', gold: '#E8A317' };

export async function loadFonts() {
  const [bold, semi] = await Promise.all([
    readFile(path.join(process.cwd(), 'public/fonts/BricolageGrotesque-ExtraBold.ttf')),
    readFile(path.join(process.cwd(), 'public/fonts/BricolageGrotesque-SemiBold.ttf')),
  ]);
  return [
    { name: 'Bricolage', data: bold, weight: 800 as const, style: 'normal' as const },
    { name: 'Bricolage', data: semi, weight: 600 as const, style: 'normal' as const },
  ];
}

/** Strip control / bidi characters, collapse whitespace, cap by code points with an ellipsis. */
export function cleanText(raw: string | null | undefined, max: number): string {
  if (!raw) return '';
  // eslint-disable-next-line no-control-regex
  const s = raw.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/g, ' ').replace(/\s+/g, ' ').trim();
  const cps = Array.from(s);
  return cps.length > max ? cps.slice(0, max - 1).join('').trimEnd() + '…' : s;
}

/**
 * The sender's message, cleaned, with money amounts blanked ("₦500,000", "N50k", "$300", "20000 naira" → "₦…").
 * The amount a gift holds is read from the chain; a message must not be able to claim a different one.
 */
export function cleanMessage(raw: string | null | undefined, max: number): string {
  const s = cleanText(raw, max);
  return s
    .replace(/(?:₦|\bngn|\bn(?=\s?\d)|\$|\busd)\s?\d[\d,.]*(?:\s*(?:k|m|million|thousand)\b)?/gi, '₦…')
    .replace(/\b\d[\d,.]*(?:\s*(?:k|m|million|thousand))?\s*(?:naira|dollars?|usdc?)\b/gi, '₦…');
}

/** Whole naira, 1 to 999,999,999. Anything else is "no amount". */
export function parseNaira(raw: string | null | undefined): number | undefined {
  if (!raw || !/^\d{1,9}(\.\d+)?$/.test(raw.trim())) return undefined;
  const n = Math.round(Number(raw));
  return n >= 1 ? n : undefined;
}

export const naira = (n: number) => '₦' + n.toLocaleString('en-US');

function Envelope() {
  return (
    <div style={{ display: 'flex', position: 'relative', width: 420, height: 300 }}>
      <svg width="420" height="300" viewBox="0 0 420 300" style={{ position: 'absolute', left: 0, top: 0 }}>
        <rect x="0" y="0" width="420" height="300" rx="36" fill={C.green} />
        <path d="M36 0 H384 Q420 0 420 36 Q420 46 412 52 L226 168 Q210 178 194 168 L8 52 Q0 46 0 36 Q0 0 36 0 Z" fill={C.greenDark} />
      </svg>
      <div style={{ display: 'flex', position: 'absolute', left: 166, top: 128, width: 88, height: 88, borderRadius: 44, background: C.gold, alignItems: 'center', justifyContent: 'center', color: C.fg, fontFamily: 'Bricolage', fontWeight: 800, fontSize: 44 }}>₦</div>
    </div>
  );
}

/** `foot` is an optional lead-in before the CoinGecko credit, e.g. 'Open your gift'. `sub` is a second line under `line`. */
export function Card(props: { kicker: string; amount?: string; line?: string; sub?: string; foot?: string }) {
  const { kicker, amount, line, sub, foot } = props;
  return (
    <div style={{ width: 1200, height: 630, display: 'flex', position: 'relative', background: C.bg, alignItems: 'center', padding: '0 80px', fontFamily: 'Bricolage', color: C.fg }}>
      <div style={{ display: 'flex', position: 'absolute', right: 0, top: 0, width: 18, height: 630, background: C.gold }} />
      <Envelope />
      <div style={{ display: 'flex', flexDirection: 'column', marginLeft: 70, width: 520, paddingBottom: 30 }}>
        <div style={{ display: 'block', width: 520, fontSize: 40, fontWeight: 600, color: C.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{kicker}</div>
        {amount ? <div style={{ display: 'flex', fontSize: amount.length > 9 ? 100 : 130, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1, margin: '12px 0 18px' }}>{amount}</div> : <div style={{ display: 'flex', height: 24 }} />}
        {line ? <div style={{ display: 'flex', fontSize: 40, fontWeight: 600, lineHeight: 1.25, overflow: 'hidden' }}>{line}</div> : null}
        {sub ? <div style={{ display: 'flex', fontSize: 36, fontWeight: 600, lineHeight: 1.25, marginTop: 8, color: C.green }}>{sub}</div> : null}
      </div>
      <div style={{ display: 'flex', position: 'absolute', left: 80, right: 98, bottom: 44, justifyContent: 'space-between', alignItems: 'center', fontSize: 26, fontWeight: 600, color: C.muted }}>
        <div style={{ display: 'flex', fontSize: 40, fontWeight: 800, color: C.fg }}>dash<span style={{ color: C.gold }}>.</span></div>
        <div style={{ display: 'flex' }}>{foot ? `${foot} · ${CG_CREDIT}` : CG_CREDIT}</div>
      </div>
    </div>
  );
}

export const PNG_HEADERS = { 'Cache-Control': 'public, max-age=86400, s-maxage=31536000, immutable' };
