// CORS + Actions headers. Every response, OPTIONS included, carries these (Solana Actions spec 2.4).
export const ACTION_VERSION = '2.4';
export const BLOCKCHAIN_ID = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';

export const ACTIONS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids',
  'Access-Control-Expose-Headers': 'X-Action-Version, X-Blockchain-Ids',
  'X-Action-Version': ACTION_VERSION,
  'X-Blockchain-Ids': BLOCKCHAIN_ID,
};

export function actionJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...ACTIONS_HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export const actionError = (message: string, status = 400): Response => actionJson({ message }, status);

export const actionOptions = (): Response => new Response(null, { status: 204, headers: ACTIONS_HEADERS });
