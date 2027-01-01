import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const revalidate = 0;

export async function GET(
  _req: Request,
  context: { params: { slug: string } }
) {
  const slug = context.params.slug;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !key) {
    return NextResponse.json({ error: 'Shop database not configured' }, { status: 503 });
  }

  const sb = createClient(url, key, {
    auth: { persistSession: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }),
    },
  });
  const { data, error } = await sb
    .from('shops')
    .select(
      'id, slug, name, tagline, phone, address, upi_id, is_open, open_hours, express_mode, require_pickup_pin, max_files_per_order, max_file_size_mb, pricing'
    )
    .eq('slug', slug)
    .maybeSingle();

  if (error || !data) {
    return NextResponse.json({ error: 'Shop not found' }, { status: 404 });
  }

  return NextResponse.json({
    id: data.id,
    slug: data.slug,
    name: data.name,
    tagline: data.tagline,
    phone: data.phone,
    address: data.address,
    upiId: data.upi_id,
    isOpen: data.is_open,
    openHours: data.open_hours,
    expressMode: Boolean(data.express_mode),
    requirePickupPin: data.require_pickup_pin,
    maxFilesPerOrder: data.max_files_per_order,
    maxFileSizeMb: data.max_file_size_mb,
    pricing: data.pricing,
  });
}
