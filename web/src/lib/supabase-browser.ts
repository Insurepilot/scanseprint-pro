import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Order, OrderFile, Shop } from './types';

let browserClient: SupabaseClient | null = null;

export function getSupabaseBrowser(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return null;
  if (!browserClient) {
    browserClient = createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return browserClient;
}

export const VAULT_BUCKET = 'print-vault';

export function slugifyShopName(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function rowToShop(row: any): Shop {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    tagline: row.tagline || '',
    ownerName: row.owner_name || '',
    phone: row.phone || '',
    address: row.address || '',
    upiId: row.upi_id || '',
    isOpen: Boolean(row.is_open),
    openHours: row.open_hours || '8:00 AM - 9:30 PM',
    autoPrintPaid: Boolean(row.auto_print_paid),
    expressMode: Boolean(row.express_mode),
    requirePickupPin: row.require_pickup_pin !== false,
    maxFilesPerOrder: Number(row.max_files_per_order) || 10,
    maxFileSizeMb: Number(row.max_file_size_mb) || 20,
    pricing: row.pricing || {
      bwSingleA4: 2,
      bwDuplexA4: 3,
      colorSingleA4: 10,
      colorDuplexA4: 18,
      a3Multiplier: 2,
      legalMultiplier: 1.25,
      bulkDiscounts: [
        { minSheets: 20, discountPercent: 10 },
        { minSheets: 50, discountPercent: 15 },
      ],
    },
    stock: row.stock || {
      a4Sheets: 500,
      a3Sheets: 100,
      legalSheets: 150,
      lowPaperThreshold: 100,
      bwTonerPercent: 100,
      colorInkPercent: 100,
      lowInkThreshold: 20,
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function rowToOrderFile(f: any): OrderFile {
  return {
    id: f.id,
    orderId: f.order_id,
    originalName: f.original_name,
    mimeType: f.mime_type || 'application/octet-stream',
    sizeBytes: Number(f.size_bytes) || 0,
    totalPages: Number(f.total_pages) || 1,
    copies: Number(f.copies) || 1,
    colorMode: f.color_mode === 'color' ? 'color' : 'bw',
    duplex: Boolean(f.duplex),
    paperSize:
      f.paper_size === 'A3' || f.paper_size === 'Legal' ? f.paper_size : 'A4',
    pageRange: f.page_range || 'all',
    orientation: f.orientation === 'landscape' ? 'landscape' : 'portrait',
    nUp: f.n_up === 2 || f.n_up === 4 ? f.n_up : 1,
    fitToPage: true,
    selectedPagesCount: Number(f.selected_pages_count) || 1,
    physicalSheets: Number(f.physical_sheets) || 1,
    subtotal: Number(f.subtotal) || 0,
    storagePath: f.storage_path || '',
    encIv: f.enc_iv || '',
    encAuthTag: f.enc_auth_tag || '',
    encrypted: Boolean(f.encrypted),
    hasBlob: Boolean(f.storage_path && !f.deleted_at),
    deletedAt: f.deleted_at || null,
  };
}

export function rowToOrder(row: any): Order {
  const files = Array.isArray(row.order_files)
    ? row.order_files.map(rowToOrderFile)
    : [];
  return {
    id: row.id,
    orderNo: row.order_no,
    pickupPin: row.pickup_pin,
    shopId: row.shop_id,
    customerName: row.customer_name || 'Walk-in Customer',
    customerPhone: row.customer_phone || '',
    notes: row.notes || '',
    paymentMethod: row.payment_method === 'cash' ? 'cash' : 'upi',
    paymentStatus: row.payment_status || 'pending',
    utrNumber: row.utr_number || '',
    status: row.status || 'queued',
    rawSubtotal: Number(row.raw_subtotal) || 0,
    discountPercent: Number(row.discount_percent) || 0,
    discountAmount: Number(row.discount_amount) || 0,
    totalAmount: Number(row.total_amount) || 0,
    totalPages: Number(row.total_pages) || 0,
    totalSheets: Number(row.total_sheets) || 0,
    bwSheets: Number(row.bw_sheets) || 0,
    colorSheets: Number(row.color_sheets) || 0,
    stockDeducted: Boolean(row.stock_deducted),
    files,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    printedAt: row.printed_at || null,
    collectedAt: row.collected_at || null,
    cancelledAt: row.cancelled_at || null,
    filesPurgedAt: row.files_purged_at || null,
    purgeReason: row.purge_reason || null,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */
