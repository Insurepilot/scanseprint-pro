import { NextResponse } from 'next/server';
import { getPrimaryShop, getShopBySlug } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _req: Request,
  context: { params: { slug: string } }
) {
  const slug = context.params.slug;
  const shop = getShopBySlug(slug) || (slug === 'demo-cyber-cafe' ? getPrimaryShop() : null);

  if (!shop) {
    return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
  }

  return NextResponse.json({
    id: shop.id,
    slug: shop.slug,
    name: shop.name,
    tagline: shop.tagline,
    phone: shop.phone,
    address: shop.address,
    upiId: shop.upiId,
    isOpen: shop.isOpen,
    openHours: shop.openHours,
    requirePickupPin: shop.requirePickupPin,
    maxFilesPerOrder: shop.maxFilesPerOrder,
    maxFileSizeMb: shop.maxFileSizeMb,
    pricing: shop.pricing,
  });
}
