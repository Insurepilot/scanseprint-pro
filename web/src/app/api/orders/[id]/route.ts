import { NextRequest, NextResponse } from 'next/server';
import { getOrderById, purgeOrderFilesManually, updateOrder, verifyAgentToken } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice(7);
      const agent = verifyAgentToken(token);
      if (!agent) {
        return NextResponse.json({ error: 'Invalid agent token' }, { status: 401 });
      }
    }

    const body = await req.json();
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
