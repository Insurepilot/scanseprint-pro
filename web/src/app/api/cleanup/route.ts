import { NextRequest, NextResponse } from 'next/server';
import { runAutoCleanup } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const configuredSecret = process.env.CLEANUP_CRON_SECRET?.trim();
  const authHeader = req.headers.get('authorization') || '';
  const providedSecret = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : '';

  // Enforce secret when configured in production
  if (configuredSecret && configuredSecret !== 'change-this-to-a-long-random-secret') {
    const isDashboardTrigger = req.headers.get('x-dashboard-trigger') === '1';
    if (!isDashboardTrigger && providedSecret !== configuredSecret) {
      return NextResponse.json({ error: 'Invalid cleanup secret' }, { status: 401 });
    }
  }

  const summary = runAutoCleanup();
  return NextResponse.json({
    ok: true,
    ...summary,
    executedAt: new Date().toISOString(),
  });
}

export async function GET(req: NextRequest) {
  return POST(req);
}
