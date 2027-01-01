import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { hashToken } from '@/lib/crypto';
import { getPrimaryShop, listOrders, verifyAgentToken } from '@/lib/store';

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

export async function GET(req: NextRequest) {
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) {
    return NextResponse.json({ error: 'Missing bearer token' }, { status: 401 });
  }

  // 1. Supabase RPC path
  const sb = getAnonSupabase();
  if (sb) {
    const { data, error } = await sb.rpc('agent_get_jobs', {
      p_token_hash: hashToken(token),
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ error: 'Unauthorized agent' }, { status: 401 });
    }
    return NextResponse.json(data, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        Pragma: 'no-cache',
      },
    });
  }

  // 2. Local fallback
  const agent = verifyAgentToken(token);
  if (!agent) {
    return NextResponse.json({ error: 'Unauthorized agent' }, { status: 401 });
  }
  const shop = getPrimaryShop();
  const autoPrintPaid = Boolean(shop?.autoPrintPaid);
  const orders = listOrders({ shopId: agent.shopId, status: 'queued' });
  const jobs = orders.filter((o) =>
    autoPrintPaid ? o.paymentStatus === 'paid' : true
  );

  return NextResponse.json({
    autoPrintPaid,
    paused: agent.paused,
    jobs: jobs.map((o) => ({
      id: o.id,
      orderNo: o.orderNo,
      customerName: o.customerName,
      paymentStatus: o.paymentStatus,
      totalAmount: o.totalAmount,
      status: o.status,
      files: o.files
        .filter((f) => f.hasBlob && !f.deletedAt)
        .map((f) => ({
          id: f.id,
          originalName: f.originalName,
          copies: f.copies,
          colorMode: f.colorMode,
          duplex: f.duplex,
          paperSize: f.paperSize,
          pageRange: f.pageRange,
          orientation: f.orientation,
          nUp: f.nUp,
          downloadUrl: `/api/orders/${o.id}/files/${f.id}`,
        })),
    })),
  });
}
