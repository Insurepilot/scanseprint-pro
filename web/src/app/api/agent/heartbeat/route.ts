import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { hashToken } from '@/lib/crypto';
import { updateAgentHeartbeat, verifyAgentToken } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const revalidate = 0;

function getAnonSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }),
    },
  });
}

export async function POST(req: NextRequest) {
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) {
    return NextResponse.json({ error: 'Missing bearer token' }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));

  // 1. Supabase RPC path
  const sb = getAnonSupabase();
  if (sb) {
    const { data, error } = await sb.rpc('agent_heartbeat', {
      p_token_hash: hashToken(token),
      p_printers: Array.isArray(body.printers) ? body.printers : null,
      p_printer_map: body.printerMap || null,
      p_paused: typeof body.paused === 'boolean' ? body.paused : null,
      p_app_version: body.appVersion || null,
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ error: 'Unauthorized agent' }, { status: 401 });
    }
    return NextResponse.json({ ok: true, agent: data });
  }

  // 2. Local fallback
  const agent = verifyAgentToken(token);
  if (!agent) {
    return NextResponse.json({ error: 'Unauthorized agent' }, { status: 401 });
  }
  const updated = updateAgentHeartbeat(agent.id, {
    printers: Array.isArray(body.printers) ? body.printers : undefined,
    printerMap: body.printerMap,
    paused: typeof body.paused === 'boolean' ? body.paused : undefined,
    appVersion: body.appVersion,
  });

  return NextResponse.json({ ok: true, agent: updated });
}
