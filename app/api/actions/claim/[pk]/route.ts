import { actionOptions } from '@/lib/blink/cors';
import { handleGet, handlePost } from '@/lib/blink/handlers';
import { liveDeps } from '@/lib/blink/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Ctx = { params: Promise<{ pk: string }> };

export const OPTIONS = async () => actionOptions();
export async function GET(_req: Request, { params }: Ctx) { return handleGet((await params).pk); }
export async function POST(req: Request, { params }: Ctx) { return handlePost((await params).pk, req, liveDeps); }
