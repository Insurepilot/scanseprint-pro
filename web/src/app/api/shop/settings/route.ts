import { NextRequest, NextResponse } from 'next/server';
import { getPrimaryShop, updateShop } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const shop = getPrimaryShop();
  if (!shop) {
    return NextResponse.json({ error: 'No shop registered' }, { status: 404 });
  }
  return NextResponse.json(shop);
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const updated = updateShop({
      name: body.name,
      slug: body.slug,
      tagline: body.tagline,
      ownerName: body.ownerName,
      phone: body.phone,
      address: body.address,
      upiId: body.upiId,
      isOpen: body.isOpen,
      openHours: body.openHours,
      autoPrintPaid: body.autoPrintPaid,
      requirePickupPin: body.requirePickupPin,
      maxFilesPerOrder: body.maxFilesPerOrder,
      maxFileSizeMb: body.maxFileSizeMb,
      pricing: body.pricing,
      stock: body.stock,
    });
    return NextResponse.json(updated);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update settings' },
      { status: 400 }
    );
  }
}
