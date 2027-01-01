import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { generateSecureToken, hashToken } from '@/lib/crypto';
import {
  createAgentPairingCode,
  exchangePairingCode,
  listAgentsPublic,
} from '@/lib/store';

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

export async function GET() {
  return NextResponse.json({ agents: listAgentsPublic() });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // Dashboard fallback (local mode only — in Supabase mode, dashboard inserts directly into public.pairing_codes)
    if (body.action === 'generate') {
      const pairing = createAgentPairingCode(body.shopId);
      return NextResponse.json(pairing, { status: 201 });
    }

    const code = String(body.code || '').trim();
    if (!code) {
      return NextResponse.json({ error: 'Pairing code is required' }, { status: 400 });
    }
    const deviceName = String(body.deviceName || 'Shop Windows PC').trim();
    const appVersion = String(body.appVersion || '1.0.1').trim();

    // 1. Primary path: Supabase RPC (works on live Vercel + Supabase without service_role!)
    const sb = getAnonSupabase();
    if (sb) {
      const rawToken = generateSecureToken(24);
      const tokenHash = hashToken(rawToken);
      const { data, error } = await sb.rpc('agent_exchange_pairing_code', {
        p_code: code,
        p_device_name: deviceName,
        p_app_version: appVersion,
        p_token_hash: tokenHash,
      });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      if (!data) {
        return NextResponse.json(
          { error: 'Invalid or expired 6-digit pairing code. Generate a fresh code in your Dashboard.' },
          { status: 401 }
        );
      }

      return NextResponse.json({
        token: rawToken,
        agent: {
          id: data.agent_id,
          deviceName,
          shopId: data.shop_id,
        },
        shop: {
          id: data.shop_id,
          name: data.shop_name,
          slug: data.shop_slug,
          autoPrintPaid: data.auto_print_paid,
        },
      });
    }

    // 2. Fallback: local JSON store
    const result = exchangePairingCode({ code, deviceName, appVersion });
    if (!result) {
      return NextResponse.json(
        { error: 'Invalid or expired 6-digit pairing code.' },
        { status: 401 }
      );
    }

    return NextResponse.json({
      token: result.token,
      agent: {
        id: result.agent.id,
        deviceName: result.agent.deviceName,
        shopId: result.agent.shopId,
      },
      shop: {
        id: result.shop.id,
        name: result.shop.name,
        slug: result.shop.slug,
        autoPrintPaid: result.shop.autoPrintPaid,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Pairing error' },
      { status: 400 }
    );
  }
}
