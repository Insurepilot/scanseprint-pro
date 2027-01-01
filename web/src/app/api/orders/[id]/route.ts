import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { hashToken } from '@/lib/crypto';
import { getOrderById, purgeOrderFilesManually, updateOrder, verifyAgentToken } from '@/lib/store';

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

export async function GET(
  _req: NextRequest,
  context: { params: { id: string } }
) {
  const order = getOrderById(context.params.id);
  if (!order) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  }
  return NextResponse.json({ order });
}

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } }
) {
  try {
    const authHeader = req.headers.get('authorization');
    const body = await req.json();

    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      const sb = getAnonSupabase();
      if (sb && body.status) {
        const { data, error } = await sb.rpc('agent_update_order_status', {
          p_token_hash: hashToken(token),
          p_order_id: context.params.id,
          p_status: body.status,
        });
        if (error) {
          return NextResponse.json({ error: error.message }, { status: 500 });
        }
        if (!data) {
          return NextResponse.json({ error: 'Invalid agent token' }, { status: 401 });
        }
        if (data.error) {
          return NextResponse.json({ error: data.error }, { status: 400 });
        }
        return NextResponse.json(data);
      }

      const agent = verifyAgentToken(token);
      if (!agent) {
        return NextResponse.json({ error: 'Invalid agent token' }, { status: 401 });
      }
    }

    const result = updateOrder(context.params.id, {
      status: body.status,
      paymentStatus: body.paymentStatus,
      utrNumber: body.utrNumber,
      verifyPin: body.verifyPin,
    });

    if (!result.order) {
      return NextResponse.json(
        { error: result.error || 'Order update failed' },
        { status: result.error?.includes('PIN') ? 403 : 404 }
      );
    }

    return NextResponse.json({ order: result.order });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Invalid request' },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: { id: string } }
) {
  const result = purgeOrderFilesManually(context.params.id);
  if (!result.order) {
    return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  }
  return NextResponse.json({
    deletedFiles: result.deletedFiles,
    order: result.order,
  });
}
