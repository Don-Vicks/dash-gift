// Request handlers for /api/actions/claim/[pk]; the route file only forwards to these.
import { PublicKey } from '@solana/web3.js';
import { ClaimError } from '@/lib/solana/claim';
import { SHOWCASE_GIFT_PUBKEY, SIM_STANDIN_WALLET } from '@/lib/solana/constants';
import { BLINK_PICKS, buildGetResponse, type ActionPostResponse } from './actions';
import { buildBlinkTx, type BlinkDeps } from './build';
import { actionError, actionJson } from './cors';

const isPubkey = (s: unknown): s is string => {
  if (typeof s !== 'string') return false;
  try { return new PublicKey(s).toBase58() === s; } catch { return false; }
};

/** Only public showcase gifts get a Blink: a normal gift's secret lives in the URL fragment, which a Blink can't carry. */
export function isShowcase(pk: string): boolean {
  return pk === (SHOWCASE_GIFT_PUBKEY || SIM_STANDIN_WALLET);
}

export function handleGet(pk: string): Response {
  if (!isPubkey(pk) || !isShowcase(pk)) {
    return actionError('This gift cannot be opened from a Blink. Gift links keep their secret after the #, which a Blink cannot carry. Open the link itself instead.', 404);
  }
  return actionJson(buildGetResponse(pk));
}

export async function handlePost(pk: string, req: Request, deps: () => BlinkDeps): Promise<Response> {
  if (!isPubkey(pk) || !isShowcase(pk)) return actionError('This gift cannot be opened from a Blink.', 404);
  const pick = new URL(req.url).searchParams.get('pick') ?? 'aaplx';
  if (!BLINK_PICKS.some((p) => p.id === pick)) return actionError(`Unknown pick "${pick}". Choose usdc, aaplx or sol.`);
  let account: unknown;
  try { account = ((await req.json()) as { account?: unknown })?.account; } catch { return actionError('Send a JSON body like {"account":"<your wallet>"}.'); }
  if (!isPubkey(account)) return actionError('"account" must be a Solana wallet address.');
  try {
    const b = await buildBlinkTx(account, pick, deps());
    const label = BLINK_PICKS.find((p) => p.id === pick)!.label;
    const body: ActionPostResponse = {
      type: 'transaction',
      transaction: b.txBase64,
      message: `Try-it Dash: about ₦2,000 of your USDC into ${label}. If you would get less than ${b.floorUi.toPrecision(4)}, nothing moves.`,
    };
    return actionJson(body);
  } catch (e) {
    if (e instanceof ClaimError) return actionError(e.message, e.code === 'OVERSIZE' ? 422 : 400);
    return actionError(e instanceof Error ? e.message : 'Could not build the transaction', 502);
  }
}
