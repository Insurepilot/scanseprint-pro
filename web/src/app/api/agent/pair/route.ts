import { NextRequest, NextResponse } from 'next/server';
import {
  createAgentPairingCode,
  exchangePairingCode,
  listAgentsPublic,
} from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ agents: listAgentsPublic() });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // Action 1: Dashboard generates a 6-digit pairing code
    if (body.action === 'generate') {
      const pairing = createAgentPairingCode(body.shopId);
      return NextResponse.json(pairing, { status: 201 });
    }

    // Action 2: Windows Print Agent exchanges code for persistent token
    if (!body.code) {
      return NextResponse.json({ error: 'Pairing code is required' }, { status: 400 });
    }
    const result = exchangePairingCode({
      code: String(body.code),
      deviceName: String(body.deviceName || 'Shop Windows PC'),
      appVersion: String(body.appVersion || '1.0.0'),
    });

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
