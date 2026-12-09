import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DELETE, GET, POST } from '@/app/api/spray-demo/[room]/route';
import { DEMO_SHARES } from '@/lib/client/spray-demo';

// Module-scope rooms survive between tests in this file, so each test uses its own room id.
const ctx = (room: string) => ({ params: Promise.resolve({ room }) });
const post = (room: string, body: unknown) =>
  POST(new Request(`http://x/api/spray-demo/${room}`, { method: 'POST', body: JSON.stringify(body) }), ctx(room));
const get = (room: string) => GET(new Request(`http://x/api/spray-demo/${room}`), ctx(room));
const del = (room: string) => DELETE(new Request(`http://x/api/spray-demo/${room}`, { method: 'DELETE' }), ctx(room));
const kept = DEMO_SHARES.slice(DEMO_SHARES.length - 4).map(([, n]) => n);

// A catch shows on the party screen only once the phone's note has flipped (1.2 s after the tap).
const afterFlip = () => vi.setSystemTime(Date.now() + 1_300);

describe('Spray demo room', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); });
  afterEach(() => { vi.useRealTimers(); });

  it('hands out the 4 kept shares in order, then is full', async () => {
    const names = ['Ada', 'Bayo', 'Chidi', 'Dupe', 'Efe'];
    const out = [];
    for (const name of names) out.push(await (await post('ROOMA1', { name })).json());
    expect(out.slice(0, 4)).toEqual(kept.map((ngn) => ({ ngn })));
    expect(out[4]).toEqual({ full: true });
    afterFlip();
    const { catches } = await (await get('rooma1')).json();
    expect(catches).toHaveLength(4);
    expect(catches.map((c: { name: string }) => c.name)).toEqual(names.slice(0, 4));
    expect(new Set(catches.map((c: { id: number }) => c.id)).size).toBe(4);
  });

  it('a catch reaches the party screen only after the phone has flipped the note', async () => {
    await post('ROOME5', { name: 'Ada' });
    expect((await (await get('ROOME5')).json()).catches).toEqual([]);
    vi.setSystemTime(Date.now() + 1_000);
    expect((await (await get('ROOME5')).json()).catches).toEqual([]);
    vi.setSystemTime(Date.now() + 200);
    expect((await (await get('ROOME5')).json()).catches.map((c: { name: string }) => c.name)).toEqual(['Ada']);
  });

  it('DELETE empties the room, and the next phone gets the first kept share again', async () => {
    await post('ROOMB2', { name: 'Ada' });
    await post('ROOMB2', { name: 'Bayo' });
    expect((await del('ROOMB2')).status).toBe(200);
    expect((await (await get('ROOMB2')).json()).catches).toEqual([]);
    expect(await (await post('ROOMB2', { name: 'Chidi' })).json()).toEqual({ ngn: kept[0] });
  });

  it('refuses a bad room and a name that cleans to nothing', async () => {
    expect((await get('x')).status).toBe(400);
    expect((await post('TOO-LONG-ROOM', { name: 'Ada' })).status).toBe(400);
    expect((await post('ROOMC3', { name: '::' })).status).toBe(400);
    expect((await post('ROOMC3', {})).status).toBe(400);
    expect((await (await get('ROOMC3')).json()).catches).toEqual([]);
  });

  it('refuses a body over 1 KB', async () => {
    expect((await post('ROOMD4', { name: 'Ada', pad: 'x'.repeat(2000) })).status).toBe(413);
  });
});
