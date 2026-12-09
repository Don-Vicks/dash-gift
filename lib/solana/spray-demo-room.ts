// Demo rooms for the zero-funds Spray demo (/spray?demo=1&room=TOLU40): lets a real phone that scans the demo TV's QR
// show up on that TV. Kept in this server's memory only: demo names and their pretend amounts, nothing else (no seeds,
// no keys, no money). A room hands out the last DEMO_ROOM_RESERVED demo shares, in order of arrival, then is full.
// On a host with several server instances (Vercel), each instance has its own rooms, so this is best effort there.
import { DEMO_ROOM_SHARES, demoRoomFrom, type DemoRoomCatch } from '@/lib/client/spray-demo';
import { cleanName } from './spray';

export const DEMO_ROOM_MAX = 50;
export const DEMO_ROOM_TTL_MS = 30 * 60_000;

interface Room { catches: DemoRoomCatch[]; exp: number }
const rooms = new Map<string, Room>();
// Catch ids never repeat (not even after a reset), so a party screen can tell an old catch from a new one.
let seq = Date.now();

function sweep(now: number) {
  for (const [id, r] of rooms) if (r.exp <= now) rooms.delete(id);
}

function live(id: string, now: number): Room | undefined {
  sweep(now);
  return rooms.get(id);
}

/** Throws on a bad room id. */
export function demoRoomId(raw: string): string {
  const id = demoRoomFrom(raw);
  if (!id) throw new Error('room must be 4 to 8 letters or digits');
  return id;
}

export function demoRoomCatches(id: string, now = Date.now()): DemoRoomCatch[] {
  return live(id, now)?.catches ?? [];
}

/** A phone catches the room's next kept share. Throws on a name that cleans to nothing. */
export function demoRoomJoin(id: string, rawName: unknown, now = Date.now()): { ngn: number } | { full: true } {
  const name = typeof rawName === 'string' ? cleanName(rawName) : '';
  if (!name) throw new Error('name is required');
  let room = live(id, now);
  if (!room) {
    if (rooms.size >= DEMO_ROOM_MAX) {
      let oldest: string | null = null, exp = Infinity;
      for (const [k, r] of rooms) if (r.exp < exp) { exp = r.exp; oldest = k; }
      if (oldest) rooms.delete(oldest);
    }
    room = { catches: [], exp: 0 };
    rooms.set(id, room);
  }
  room.exp = now + DEMO_ROOM_TTL_MS;
  if (room.catches.length >= DEMO_ROOM_SHARES.length) return { full: true };
  const ngn = DEMO_ROOM_SHARES[room.catches.length];
  room.catches.push({ id: ++seq, name, ngn, at: now });
  return { ngn };
}

/** Empty the room, so every kept share is free again. */
export function demoRoomReset(id: string, now = Date.now()): void {
  const room = live(id, now);
  if (room) { room.catches = []; room.exp = now + DEMO_ROOM_TTL_MS; }
}
