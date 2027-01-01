import { NextRequest, NextResponse } from 'next/server';
import { getPrimaryShop, listOrders, verifyAgentToken } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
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
