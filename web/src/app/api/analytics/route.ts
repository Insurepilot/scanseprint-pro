import { NextResponse } from 'next/server';
import { getAnalytics, getAuditLogs, listAgentsPublic } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const analytics = getAnalytics();
  const auditLogs = getAuditLogs(40);
  const agents = listAgentsPublic();
  return NextResponse.json({ analytics, auditLogs, agents });
}
