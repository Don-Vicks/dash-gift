import type { SendBuildRequest, SendBuildResponse } from '@/lib/api-contract';
import { assertPubkey, fail, json, parseRaw, readJson } from '@/lib/solana/http';
import { buildSendTx } from '@/lib/solana/send';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const b = await readJson<SendBuildRequest>(req);
    const r = await buildSendTx({ sender: assertPubkey(b.sender, 'sender'), giftPubkey: assertPubkey(b.giftPubkey, 'giftPubkey'), usdcRaw: parseRaw(b.usdcRaw, 'usdcRaw') });
    return json<SendBuildResponse>({ txBase64: r.txBase64, feeLamports: r.feeLamports });
  } catch (e) {
    return fail(e);
  }
}
