import { NextRequest, NextResponse } from 'next/server';
import { updateAgentHeartbeat, verifyAgentToken } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const agent = verifyAgentToken(token);

  if (!agent) {
    return NextResponse.json({ error: 'Unauthorized agent' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const updated = updateAgentHeartbeat(agent.id, {
    printers: Array.isArray(body.printers) ? body.printers : undefined,
    printerMap: body.printerMap,
    paused: typeof body.paused === 'boolean' ? body.paused : undefined,
    appVersion: body.appVersion,
  });

  return NextResponse.json({ ok: true, agent: updated });
}
