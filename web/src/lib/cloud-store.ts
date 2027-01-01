import { getSupabaseAdmin, VAULT_BUCKET } from './supabase';
import { encryptBuffer, decryptBuffer, generatePickupPin } from './crypto';
import { calculateOrderTotals } from './pricing';
import { Order, OrderFileInput, PaymentMethod, Shop } from './types';

/**
 * Production Supabase adapter matching web/supabase/schema.sql.
 * Automatically activated when DATA_MODE=supabase and Supabase env vars are set.
 */
export async function cloudGetShopBySlug(slug: string): Promise<Shop | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return null;

  const { data, error } = await sb
    .from('shops')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();

  if (error || !data) return null;

  return {
    id: data.id,
    slug: data.slug,
    name: data.name,
    tagline: data.tagline || '',
    ownerName: data.owner_name || '',
    phone: data.phone || '',
    address: data.address || '',
    upiId: data.upi_id || '',
    isOpen: Boolean(data.is_open),
    openHours: data.open_hours || '8:00 AM - 9:30 PM',
    autoPrintPaid: Boolean(data.auto_print_paid),
    requirePickupPin: Boolean(data.require_pickup_pin),
    maxFilesPerOrder: data.max_files_per_order || 10,
    maxFileSizeMb: data.max_file_size_mb || 20,
    pricing: data.pricing,
    stock: data.stock,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

export async function cloudSaveEncryptedOrder(params: {
  shop: Shop;
  customerName: string;
  customerPhone: string;
  notes: string;
  paymentMethod: PaymentMethod;
  utrNumber: string;
  files: Array<{ meta: OrderFileInput; buffer: Buffer }>;
}): Promise<Order> {
  const sb = getSupabaseAdmin();
  if (!sb) throw new Error('Supabase is not configured');

  const totals = calculateOrderTotals(
    params.files.map((f) => f.meta),
    params.shop.pricing
  );
  const orderNo = `SP-${Date.now().toString().slice(-6)}`;
  const pickupPin = generatePickupPin();
  const paymentStatus =
    params.paymentMethod === 'upi' && params.utrNumber.trim().length >= 6
      ? 'awaiting_verify'
      : 'pending';

  const { data: orderRow, error: orderErr } = await sb
    .from('orders')
    .insert({
      order_no: orderNo,
      pickup_pin: pickupPin,
      shop_id: params.shop.id,
      customer_name: params.customerName.trim() || 'Walk-in Customer',
      customer_phone: params.customerPhone.trim(),
      notes: params.notes.trim(),
      payment_method: params.paymentMethod,
      payment_status: paymentStatus,
      utr_number: params.utrNumber.trim(),
      status: 'queued',
      raw_subtotal: totals.rawSubtotal,
      discount_percent: totals.discountPercent,
      discount_amount: totals.discountAmount,
      total_amount: totals.totalAmount,
      total_pages: totals.totalPages,
      total_sheets: totals.totalSheets,
      bw_sheets: totals.bwSheets,
      color_sheets: totals.colorSheets,
    })
    .select('*')
    .single();

  if (orderErr || !orderRow) {
    throw new Error(orderErr?.message || 'Failed to insert order in Supabase');
  }

  const savedFiles = [];
  for (let i = 0; i < params.files.length; i++) {
    const item = params.files[i];
    const calc = totals.breakdown[i];
    const enc = encryptBuffer(item.buffer);
    const storagePath = `${params.shop.id}/${orderRow.id}/${Date.now()}_${i}.enc`;

    const { error: uploadErr } = await sb.storage
      .from(VAULT_BUCKET)
      .upload(storagePath, enc.ciphertext, {
        contentType: 'application/octet-stream',
        upsert: false,
      });

    if (uploadErr) {
      throw new Error(`Encrypted storage upload failed: ${uploadErr.message}`);
    }

    const { data: fileRow, error: fileErr } = await sb
      .from('order_files')
      .insert({
        order_id: orderRow.id,
        original_name: item.meta.originalName,
        mime_type: item.meta.mimeType,
        size_bytes: item.meta.sizeBytes,
        total_pages: item.meta.totalPages,
        copies: item.meta.copies,
        color_mode: item.meta.colorMode,
        duplex: item.meta.duplex,
        paper_size: item.meta.paperSize,
        page_range: item.meta.pageRange,
        orientation: item.meta.orientation,
        n_up: item.meta.nUp,
        selected_pages_count: calc.selectedPagesCount,
        physical_sheets: calc.physicalSheets,
        subtotal: calc.subtotal,
        storage_path: storagePath,
        enc_iv: enc.iv,
        enc_auth_tag: enc.authTag,
        encrypted: true,
      })
      .select('*')
      .single();

    if (fileErr || !fileRow) {
      throw new Error(fileErr?.message || 'Failed to insert order file row');
    }

    savedFiles.push({
      ...item.meta,
      id: fileRow.id,
      orderId: orderRow.id,
      selectedPagesCount: calc.selectedPagesCount,
      physicalSheets: calc.physicalSheets,
      subtotal: calc.subtotal,
      storagePath,
      encIv: enc.iv,
      encAuthTag: enc.authTag,
      encrypted: true,
      hasBlob: true,
      deletedAt: null,
    });
  }

  await sb.from('privacy_audit_logs').insert({
    shop_id: params.shop.id,
    order_no: orderNo,
    action: 'encrypted_upload',
    detail: `${savedFiles.length} file(s) encrypted with AES-256-GCM and stored in private Supabase vault.`,
  });

  return {
    id: orderRow.id,
    orderNo,
    pickupPin,
    shopId: params.shop.id,
    customerName: orderRow.customer_name,
    customerPhone: orderRow.customer_phone,
    notes: orderRow.notes,
    paymentMethod: params.paymentMethod,
    paymentStatus,
    utrNumber: orderRow.utr_number,
    status: 'queued',
    rawSubtotal: totals.rawSubtotal,
    discountPercent: totals.discountPercent,
    discountAmount: totals.discountAmount,
    totalAmount: totals.totalAmount,
    totalPages: totals.totalPages,
    totalSheets: totals.totalSheets,
    bwSheets: totals.bwSheets,
    colorSheets: totals.colorSheets,
    stockDeducted: false,
    files: savedFiles,
    createdAt: orderRow.created_at,
    updatedAt: orderRow.updated_at,
    printedAt: null,
    collectedAt: null,
    cancelledAt: null,
    filesPurgedAt: null,
    purgeReason: null,
  };
}

export async function cloudReadDecryptedFile(fileId: string) {
  const sb = getSupabaseAdmin();
  if (!sb) return null;

  const { data: fileRow } = await sb
    .from('order_files')
    .select('*')
    .eq('id', fileId)
    .is('deleted_at', null)
    .maybeSingle();

  if (!fileRow?.storage_path) return null;

  const { data: blob, error } = await sb.storage
    .from(VAULT_BUCKET)
    .download(fileRow.storage_path);

  if (error || !blob) return null;

  const encryptedBytes = Buffer.from(await blob.arrayBuffer());
  const plainBuffer = decryptBuffer(
    encryptedBytes,
    fileRow.enc_iv,
    fileRow.enc_auth_tag
  );
  return {
    buffer: plainBuffer,
    originalName: fileRow.original_name as string,
    mimeType: fileRow.mime_type as string,
  };
}

export async function cloudRunAutoCleanup() {
  const sb = getSupabaseAdmin();
  if (!sb) return { scannedOrders: 0, purgedOrders: 0, deletedFiles: 0 };

  const nowMs = Date.now();
  const twoHoursAgo = new Date(nowMs - 2 * 60 * 60 * 1000).toISOString();
  const dayAgo = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();

  const { data: expiredOrders } = await sb
    .from('orders')
    .select('id, order_no, shop_id, status, printed_at, cancelled_at, created_at')
    .is('files_purged_at', null)
    .or(
      `status.eq.collected,and(status.eq.printed,printed_at.lte.${twoHoursAgo}),and(status.eq.cancelled,cancelled_at.lte.${twoHoursAgo}),created_at.lte.${dayAgo}`
    );

  let purgedOrders = 0;
  let deletedFiles = 0;

  for (const order of expiredOrders || []) {
    const { data: files } = await sb
      .from('order_files')
      .select('id, storage_path')
      .eq('order_id', order.id)
      .is('deleted_at', null);

    const paths = (files || [])
      .map((f) => f.storage_path)
      .filter(Boolean) as string[];

    if (paths.length > 0) {
      await sb.storage.from(VAULT_BUCKET).remove(paths);
      await sb
        .from('order_files')
        .update({ deleted_at: new Date().toISOString() })
        .eq('order_id', order.id);
      deletedFiles += paths.length;
    }

    await sb
      .from('orders')
      .update({
        files_purged_at: new Date().toISOString(),
        purge_reason: 'cloud_auto_ttl',
      })
      .eq('id', order.id);

    await sb.from('privacy_audit_logs').insert({
      shop_id: order.shop_id,
      order_no: order.order_no,
      action: 'auto_purge',
      detail: `Cloud TTL wiped ${paths.length} encrypted file(s).`,
    });

    purgedOrders++;
  }

  return {
    scannedOrders: (expiredOrders || []).length,
    purgedOrders,
    deletedFiles,
  };
}
