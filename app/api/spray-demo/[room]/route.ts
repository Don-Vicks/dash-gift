// The zero-funds Spray demo room: GET the catches, POST { name } to catch the next kept share, DELETE to empty it.
// Only demo names live here (in memory); no seeds, keys or money. See lib/solana/spray-demo-room.ts.
import { fail, json } from '@/lib/solana/http';
import { demoRoomCatches, demoRoomId, demoRoomJoin, demoRoomReset } from '@/lib/solana/spray-demo-room';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ room: string }> };
const BODY_MAX = 1024;

export async function GET(_req: Request, ctx: Ctx) {
  try {
    const id = demoRoomId((await ctx.params).room);
    return json({ catches: demoRoomCatches(id) });
  } catch (e) {
    return fail(e, 400);
  }
}

export async function POST(req: Request, ctx: Ctx) {
  try {
    const id = demoRoomId((await ctx.params).room);
    const text = await req.text();
    if (text.length > BODY_MAX) return json({ error: 'body too large' }, 413);
    let name: unknown;
    try { name = (JSON.parse(text) as { name?: unknown } | null)?.name; } catch { throw new Error('body must be JSON'); }
    return json(demoRoomJoin(id, name));
  } catch (e) {
    return fail(e, 400);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const id = demoRoomId((await ctx.params).room);
    demoRoomReset(id);
    return json({ ok: true });
  } catch (e) {
    return fail(e, 400);
  }
}
