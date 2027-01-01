import { NextRequest, NextResponse } from 'next/server';
import { getPrimaryShop, getShopBySlug, listOrders, saveEncryptedOrder } from '@/lib/store';
import { OrderFileInput, PaymentMethod } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status') || 'all';
  const search = searchParams.get('search') || '';
  const orders = listOrders({ status, search });
  return NextResponse.json({ orders });
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const shopSlug = String(formData.get('shopSlug') || '');
    const shop = getShopBySlug(shopSlug) || getPrimaryShop();

    if (!shop) {
      return NextResponse.json(
        { error: 'Shop not found. Please register a shop first.' },
        { status: 404 }
      );
    }

    if (!shop.isOpen) {
      return NextResponse.json(
        { error: 'Shop is currently closed. Please try again during opening hours.' },
        { status: 400 }
      );
    }

    const customerName = String(formData.get('customerName') || 'Walk-in Customer');
    const customerPhone = String(formData.get('customerPhone') || '');
    const notes = String(formData.get('notes') || '');
    const paymentMethodRaw = String(formData.get('paymentMethod') || 'upi');
    const paymentMethod: PaymentMethod = paymentMethodRaw === 'cash' ? 'cash' : 'upi';
    const utrNumber = String(formData.get('utrNumber') || '');
    const metaRaw = String(formData.get('filesMeta') || '[]');
    const filesMeta = JSON.parse(metaRaw) as OrderFileInput[];
    const uploadedFiles = formData.getAll('files') as File[];

    if (!uploadedFiles.length) {
      return NextResponse.json(
        { error: 'Please upload at least one PDF or image file.' },
        { status: 400 }
      );
    }
    if (uploadedFiles.length > shop.maxFilesPerOrder) {
      return NextResponse.json(
        { error: `Maximum ${shop.maxFilesPerOrder} files allowed per order.` },
        { status: 400 }
      );
    }

    const maxBytes = shop.maxFileSizeMb * 1024 * 1024;
    const processed: Array<{ meta: OrderFileInput; buffer: Buffer }> = [];

    for (let i = 0; i < uploadedFiles.length; i++) {
      const f = uploadedFiles[i];
      if (!f || typeof f.arrayBuffer !== 'function') continue;

      const mime = (f.type || '').toLowerCase();
      if (mime && !ALLOWED_TYPES.has(mime)) {
        return NextResponse.json(
          { error: `Unsupported file type: ${f.name}. Only PDF, JPG, PNG, and WEBP are allowed.` },
          { status: 400 }
        );
      }
      if (f.size > maxBytes) {
        return NextResponse.json(
          { error: `${f.name} exceeds ${shop.maxFileSizeMb} MB limit.` },
          { status: 400 }
        );
      }

      const arrBuf = await f.arrayBuffer();
      const buffer = Buffer.from(arrBuf);
      const clientMeta = filesMeta[i] || ({} as Partial<OrderFileInput>);

      const meta: OrderFileInput = {
        originalName: f.name || `document-${i + 1}.pdf`,
        mimeType: mime || 'application/octet-stream',
        sizeBytes: f.size,
        totalPages: Math.max(1, Math.min(2000, Number(clientMeta.totalPages) || 1)),
        copies: Math.max(1, Math.min(500, Number(clientMeta.copies) || 1)),
        colorMode: clientMeta.colorMode === 'color' ? 'color' : 'bw',
        duplex: Boolean(clientMeta.duplex),
        paperSize:
          clientMeta.paperSize === 'A3' || clientMeta.paperSize === 'Legal'
            ? clientMeta.paperSize
            : 'A4',
        pageRange: String(clientMeta.pageRange || 'all').slice(0, 80),
        orientation:
          clientMeta.orientation === 'landscape' ? 'landscape' : 'portrait',
        nUp: clientMeta.nUp === 2 || clientMeta.nUp === 4 ? clientMeta.nUp : 1,
        fitToPage: clientMeta.fitToPage !== false,
      };
      processed.push({ meta, buffer });
    }

    const order = saveEncryptedOrder({
      shopSlug: shop.slug,
      customerName,
      customerPhone,
      notes,
      paymentMethod,
      utrNumber,
      files: processed,
    });

    return NextResponse.json({ order }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create print order' },
      { status: 500 }
    );
  }
}
