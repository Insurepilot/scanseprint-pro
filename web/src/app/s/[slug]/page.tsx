'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import QRCode from 'qrcode';
import {
  Upload,
  Camera,
  FileText,
  Image as ImageIcon,
  Trash2,
  ShieldCheck,
  IndianRupee,
  Banknote,
  CheckCircle2,
  Clock,
  Printer,
  Copy,
  Sparkles,
  AlertCircle,
  Search,
  KeyRound,
  RefreshCw,
  Eye,
  X,
  Zap,
  ExternalLink,
} from 'lucide-react';
import {
  ColorMode,
  NUpOption,
  Order,
  OrderFileInput,
  Orientation,
  PaperSize,
  PaymentMethod,
  Shop,
} from '@/lib/types';
import {
  buildUpiUri,
  calculateOrderTotals,
  formatBytes,
  formatINR,
} from '@/lib/pricing';
import { countPdfPagesClient, arrangeIdCardOnA4 } from '@/lib/pdf-utils';
import { cleanDocumentImage, DocCleanMode } from '@/lib/ai-doc-clean';
import LivePrinter3D from '@/components/LivePrinter3D';
import { playPrinterStartSound, playPrintDoneSound } from '@/components/SoundAlert';
import { useLang } from '@/components/LangContext';
import { OrderStatusBadge, PaymentStatusBadge } from '@/components/StatusBadge';
import {
  getSupabaseBrowser,
  rowToOrder,
  rowToShop,
  VAULT_BUCKET,
} from '@/lib/supabase-browser';

interface PendingFile {
  localId: string;
  file: File;
  meta: OrderFileInput;
}

export default function CustomerUploadPage() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug || '';
  const { t } = useLang();
  const supabase = getSupabaseBrowser();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [shop, setShop] = useState<Shop | null>(null);
  const [loadingShop, setLoadingShop] = useState(true);
  const [error, setError] = useState('');

  const [items, setItems] = useState<PendingFile[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [utrNumber, setUtrNumber] = useState('');
  const [upiQrDataUrl, setUpiQrDataUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [trackQuery, setTrackQuery] = useState('');
  const [copiedOrderNo, setCopiedOrderNo] = useState(false);

  // Pre-Print Preview Modal before submitting order
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [focusPreviewId, setFocusPreviewId] = useState<string | null>(null);

  // Maintain live object URLs for uploaded files so user can always preview before printing
  useEffect(() => {
    const map: Record<string, string> = {};
    for (const it of items) {
      map[it.localId] = URL.createObjectURL(it.file);
    }
    setPreviewUrls(map);
    return () => {
      Object.values(map).forEach((u) => URL.revokeObjectURL(u));
    };
  }, [items]);

  // Smart AI ID Card Front+Back A4 Maker
  const [idModeOpen, setIdModeOpen] = useState(false);
  const [idFront, setIdFront] = useState<File | null>(null);
  const [idBack, setIdBack] = useState<File | null>(null);
  const [idCleanMode, setIdCleanMode] = useState<DocCleanMode>('color-clean');
  const [idAutoCrop, setIdAutoCrop] = useState(true);
  const [idCopiesOnPage, setIdCopiesOnPage] = useState(1);
  const [idFrontPreview, setIdFrontPreview] = useState('');
  const [idBackPreview, setIdBackPreview] = useState('');
  const [idProcessing, setIdProcessing] = useState(false);

  // Instant live AI preview inside Customer Smart ID Card mode
  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      try {
        if (idFront) {
          const cf = await cleanDocumentImage(idFront, { mode: idCleanMode, autoCrop: idAutoCrop, sharpen: true });
          if (!cancelled) setIdFrontPreview(cf.dataUrl);
        }
        if (idBack) {
          const cb = await cleanDocumentImage(idBack, { mode: idCleanMode, autoCrop: idAutoCrop, sharpen: true });
          if (!cancelled) setIdBackPreview(cb.dataUrl);
        }
      } catch {
        // ignore decode race
      }
    }
    if (idFront || idBack) refresh();
    return () => { cancelled = true; };
  }, [idFront, idBack, idCleanMode, idAutoCrop]);

  // Load real shop directly from Supabase
  useEffect(() => {
    let alive = true;
    async function load() {
      if (!supabase || !slug) {
        if (alive) {
          setError('Shop not found.');
          setLoadingShop(false);
        }
        return;
      }
      setLoadingShop(true);
      const { data, error: err } = await supabase
        .from('shops')
        .select('*')
        .eq('slug', slug)
        .maybeSingle();

      if (!alive) return;
      if (err || !data) {
        setError('No print shop exists at this QR URL.');
        setShop(null);
      } else {
        setShop(rowToShop(data));
      }
      setLoadingShop(false);
    }
    load();
    return () => {
      alive = false;
    };
  }, [supabase, slug]);

  // Live totals
  const totals = useMemo(() => {
    if (!shop) {
      return {
        breakdown: [],
        rawSubtotal: 0,
        discountPercent: 0,
        discountAmount: 0,
        totalAmount: 0,
        totalPages: 0,
        totalSheets: 0,
        bwSheets: 0,
        colorSheets: 0,
      };
    }
    return calculateOrderTotals(
      items.map((x) => x.meta),
      shop.pricing
    );
  }, [items, shop]);

  const nextDiscountTier = useMemo(() => {
    if (!shop?.pricing?.bulkDiscounts?.length) return null;
    const sorted = [...shop.pricing.bulkDiscounts].sort(
      (a, b) => a.minSheets - b.minSheets
    );
    return sorted.find((tier) => tier.minSheets > totals.totalSheets) || null;
  }, [shop, totals.totalSheets]);

  const upiUri = useMemo(() => {
    if (!shop?.upiId || totals.totalAmount <= 0) return '';
    return buildUpiUri({
      upiId: shop.upiId,
      shopName: shop.name,
      amount: totals.totalAmount,
      note: customerName ? `Print-${customerName}` : 'Print Order',
    });
  }, [shop, totals.totalAmount, customerName]);

  useEffect(() => {
    if (!upiUri) {
      setUpiQrDataUrl('');
      return;
    }
    QRCode.toDataURL(upiUri, { width: 220, margin: 1 })
      .then(setUpiQrDataUrl)
      .catch(() => setUpiQrDataUrl(''));
  }, [upiUri]);

  // Live Supabase Realtime tracker for submitted order
  useEffect(() => {
    if (!supabase || !activeOrder) return;
    const channel = supabase
      .channel(`track-order-${activeOrder.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'orders',
          filter: `id=eq.${activeOrder.id}`,
        },
        async () => {
          const { data } = await supabase
            .from('orders')
            .select('*, order_files(*)')
            .eq('id', activeOrder.id)
            .maybeSingle();
          if (data) {
            const nextOrder = rowToOrder(data);
            if (nextOrder.status === 'printing' && activeOrder.status !== 'printing') {
              playPrinterStartSound();
            } else if (nextOrder.status === 'printed' && activeOrder.status !== 'printed') {
              playPrintDoneSound();
            }
            setActiveOrder(nextOrder);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, activeOrder]);

  async function handleFilesAdded(fileList: FileList | null) {
    if (!fileList || !shop) return;
    setError('');
    const remaining = shop.maxFilesPerOrder - items.length;
    if (remaining <= 0) {
      setError(`Maximum ${shop.maxFilesPerOrder} files allowed per order.`);
      return;
    }

    const chosen = Array.from(fileList).slice(0, remaining);
    const added: PendingFile[] = [];

    for (const file of chosen) {
      if (file.size > shop.maxFileSizeMb * 1024 * 1024) {
        setError(`${file.name} exceeds ${shop.maxFileSizeMb} MB limit.`);
        continue;
      }
      const totalPages = await countPdfPagesClient(file);
      added.push({
        localId: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        file,
        meta: {
          originalName: file.name,
          mimeType: file.type || 'application/pdf',
          sizeBytes: file.size,
          totalPages,
          copies: 1,
          colorMode: 'bw',
          duplex: false,
          paperSize: 'A4',
          pageRange: 'all',
          orientation: 'portrait',
          nUp: 1,
          fitToPage: true,
        },
      });
    }

    setItems((prev) => [...prev, ...added]);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  }

  function updateItemMeta(localId: string, patch: Partial<OrderFileInput>) {
    setItems((prev) =>
      prev.map((it) =>
        it.localId === localId ? { ...it, meta: { ...it.meta, ...patch } } : it
      )
    );
  }

  function removeItem(localId: string) {
    setItems((prev) => prev.filter((it) => it.localId !== localId));
  }

  async function handleBuildSmartIdCard() {
    if (!idFront) {
      setError('Please select at least the Front side photo of your ID card.');
      return;
    }
    setIdProcessing(true);
    setError('');
    try {
      const cleanedFront = await cleanDocumentImage(idFront, {
        mode: idCleanMode,
        autoCrop: idAutoCrop,
        sharpen: true,
      });
      setIdFrontPreview(cleanedFront.dataUrl);
      const frontFile = new File([cleanedFront.blob], 'id-front-clean.jpg', {
        type: 'image/jpeg',
      });

      let backFile: File | null = null;
      if (idBack) {
        const cleanedBack = await cleanDocumentImage(idBack, {
          mode: idCleanMode,
          autoCrop: idAutoCrop,
          sharpen: true,
        });
        setIdBackPreview(cleanedBack.dataUrl);
        backFile = new File([cleanedBack.blob], 'id-back-clean.jpg', {
          type: 'image/jpeg',
        });
      }

      const pdfBytes = await arrangeIdCardOnA4({
        front: frontFile,
        back: backFile,
        copies: idCopiesOnPage,
        drawBorder: true,
        scalePercent: 118,
      });
      const copyBuf = pdfBytes.buffer.slice(
        pdfBytes.byteOffset,
        pdfBytes.byteOffset + pdfBytes.byteLength
      ) as ArrayBuffer;
      const combinedPdf = new File([copyBuf], 'ID-Card-A4-BothSides-AI-Clean.pdf', {
        type: 'application/pdf',
      });

      setItems((prev) => [
        ...prev,
        {
          localId: `id_${Date.now()}`,
          file: combinedPdf,
          meta: {
            originalName: combinedPdf.name,
            mimeType: 'application/pdf',
            sizeBytes: combinedPdf.size,
            totalPages: 1,
            copies: 1,
            colorMode: idCleanMode === 'bw-xerox' ? 'bw' : 'color',
            duplex: false,
            paperSize: 'A4',
            pageRange: 'all',
            orientation: 'portrait',
            nUp: 1,
            fitToPage: true,
          },
        },
      ]);
      setIdModeOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ID card processing failed');
    } finally {
      setIdProcessing(false);
    }
  }

  async function handleOpenPreview(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !shop) return;
    if (items.length === 0) {
      setError(t('Please upload at least 1 file.', 'कृपया कम से कम 1 फाइल अपलोड करें।'));
      return;
    }
    setError('');
    setFocusPreviewId(null);
    setPreviewOpen(true);
  }

  async function submitConfirmedOrder() {
    if (!supabase || !shop || items.length === 0) return;

    setError('');
    setSubmitting(true);
    try {
      const isExpress = Boolean(shop.expressMode);
      const orderNo = `SP-${Date.now().toString().slice(-6)}`;
      const pickupPin = String(Math.floor(1000 + Math.random() * 9000));
      const paymentStatus =
        paymentMethod === 'upi' && utrNumber.trim().length >= 6
          ? 'awaiting_verify'
          : 'pending';

      const { data: orderRow, error: orderErr } = await supabase
        .from('orders')
        .insert({
          order_no: orderNo,
          pickup_pin: pickupPin,
          shop_id: shop.id,
          customer_name: customerName.trim() || 'Walk-in Customer',
          customer_phone: customerPhone.trim(),
          notes: notes.trim(),
          payment_method: paymentMethod,
          payment_status: paymentStatus,
          utr_number: utrNumber.trim(),
          status: isExpress ? 'printing' : 'queued',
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
        throw new Error(orderErr?.message || 'Failed to create print order');
      }

      // Upload each real document straight into private Supabase Storage bucket
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const calc = totals.breakdown[i];
        const safeName = it.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const storagePath = `${shop.id}/${orderRow.id}/${Date.now()}_${i}_${safeName}`;

        const { error: upErr } = await supabase.storage
          .from(VAULT_BUCKET)
          .upload(storagePath, it.file, {
            contentType: it.file.type || 'application/octet-stream',
            upsert: false,
          });

        if (upErr) {
          throw new Error(`Upload failed for ${it.file.name}: ${upErr.message}`);
        }

        const { error: fErr } = await supabase.from('order_files').insert({
          order_id: orderRow.id,
          original_name: it.meta.originalName,
          mime_type: it.meta.mimeType,
          size_bytes: it.meta.sizeBytes,
          total_pages: it.meta.totalPages,
          copies: it.meta.copies,
          color_mode: it.meta.colorMode,
          duplex: it.meta.duplex,
          paper_size: it.meta.paperSize,
          page_range: it.meta.pageRange,
          orientation: it.meta.orientation,
          n_up: it.meta.nUp,
          selected_pages_count: calc.selectedPagesCount,
          physical_sheets: calc.physicalSheets,
          subtotal: calc.subtotal,
          storage_path: storagePath,
          encrypted: true,
        });

        if (fErr) throw new Error(fErr.message);
      }

      await supabase.from('privacy_audit_logs').insert({
        shop_id: shop.id,
        order_no: orderNo,
        action: 'encrypted_upload',
        detail: `${items.length} file(s) uploaded into private owner-only vault.`,
      });

      const { data: fullOrder } = await supabase
        .from('orders')
        .select('*, order_files(*)')
        .eq('id', orderRow.id)
        .maybeSingle();

      if (isExpress) {
        playPrinterStartSound();
      }
      setPreviewOpen(false);
      setFocusPreviewId(null);
      setActiveOrder(fullOrder ? rowToOrder(fullOrder) : rowToOrder(orderRow));
      setItems([]);
      setNotes('');
      setUtrNumber('');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTrackLookup(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !shop || !trackQuery.trim()) return;
    setError('');
    const { data, error: err } = await supabase
      .from('orders')
      .select('*, order_files(*)')
      .eq('shop_id', shop.id)
      .ilike('order_no', trackQuery.trim())
      .maybeSingle();

    if (err || !data) {
      setError('Order not found for this shop. Check your Order # (e.g. SP-123456).');
      return;
    }
    setActiveOrder(rowToOrder(data));
  }

  if (loadingShop) {
    return (
      <div className="mx-auto flex max-w-2xl items-center justify-center px-4 py-20 text-slate-500">
        <RefreshCw className="mr-2 h-5 w-5 animate-spin text-orange-600" />
        Loading print shop…
      </div>
    );
  }

  if (!shop) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <AlertCircle className="mx-auto h-10 w-10 text-orange-500" />
        <h2 className="mt-3 text-xl font-black text-slate-900">Shop not found</h2>
        <p className="mt-1 text-sm text-slate-600">{error || 'This QR URL is not registered yet.'}</p>
        <Link
          href="/login"
          className="btn-shimmer mt-5 inline-flex rounded-xl px-5 py-2.5 text-sm font-bold text-white"
        >
          Create Your Own Shop QR →
        </Link>
      </div>
    );
  }

  if (activeOrder) {
    const steps: Array<{ key: Order['status']; label: string }> = [
      { key: 'queued', label: t('Queued', 'कतार में') },
      { key: 'printing', label: t('Printing', 'प्रिंट हो रहा है') },
      { key: 'printed', label: t('Ready', 'तैयार है') },
      { key: 'collected', label: t('Collected', 'लिया गया') },
    ];
    const currentIdx =
      activeOrder.status === 'cancelled'
        ? -1
        : steps.findIndex((s) => s.key === activeOrder.status);

    return (
      <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Live Order Tracker
              </div>
              <div className="mt-2 flex items-center gap-2">
                <h1 className="text-2xl font-extrabold text-slate-900">{activeOrder.orderNo}</h1>
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(activeOrder.orderNo);
                    setCopiedOrderNo(true);
                    setTimeout(() => setCopiedOrderNo(false), 1800);
                  }}
                  className="rounded-md bg-slate-100 p-1.5 text-slate-600"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                {copiedOrderNo && <span className="text-xs font-bold text-emerald-600">Copied!</span>}
              </div>
              <p className="text-sm text-slate-500">{shop.name}</p>
            </div>

            <div className="rounded-2xl border-2 border-dashed border-orange-300 bg-orange-50 px-4 py-2.5 text-center">
              <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-orange-700">
                <KeyRound className="h-3 w-3" /> Pickup PIN
              </div>
              <div className="text-2xl font-black tracking-widest text-slate-900">
                {activeOrder.pickupPin}
              </div>
            </div>
          </div>

          <div className="my-5">
            {(activeOrder.status === 'printing' || activeOrder.status === 'printed') && (
              <div className="mb-4">
                <LivePrinter3D
                  orderNo={activeOrder.orderNo}
                  label={
                    activeOrder.status === 'printing'
                      ? 'Your pages are printing right now on the shop printer!'
                      : 'Printed & ready! Show Pickup PIN at the counter.'
                  }
                  status={activeOrder.status === 'printing' ? 'printing' : 'printed'}
                />
              </div>
            )}
            <div className="grid grid-cols-4 gap-2">
            {steps.map((s, idx) => {
              const done = idx <= currentIdx;
              return (
                <div key={s.key} className="text-center">
                  <div className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${done ? 'bg-orange-600 text-white' : 'bg-slate-100 text-slate-400'}`}>
                    {idx + 1}
                  </div>
                  <p className={`mt-1.5 text-[11px] font-semibold ${done ? 'text-slate-900' : 'text-slate-400'}`}>
                    {s.label}
                  </p>
                </div>
              );
            })}
          </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-50 p-4">
            <OrderStatusBadge status={activeOrder.status} />
            <PaymentStatusBadge status={activeOrder.paymentStatus} />
            <span className="ml-auto text-lg font-extrabold text-slate-900">
              {formatINR(activeOrder.totalAmount)}
            </span>
          </div>

          <div className="mt-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
            Show Pickup PIN <strong>{activeOrder.pickupPin}</strong> at the counter. Your files wipe immediately after handover.
          </div>

          <button
            onClick={() => setActiveOrder(null)}
            className="btn-shimmer mt-6 w-full rounded-xl py-2.5 text-sm font-bold text-white"
          >
            Place Another Print Order
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">{shop.name}</h1>
              <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${shop.isOpen ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                {shop.isOpen ? 'OPEN' : 'CLOSED'}
              </span>
              {shop.expressMode && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-black text-amber-800">
                  <Zap className="h-3 w-3 fill-amber-500 text-amber-600" />
                  EXPRESS AUTO-PRINT
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-slate-600">{shop.tagline}</p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
              <Clock className="h-3.5 w-3.5" /> {shop.openHours} {shop.address ? `· ${shop.address}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <div className="rounded-xl bg-slate-50 px-3 py-2 text-center">
              <p className="text-[10px] font-semibold uppercase text-slate-500">B&W A4</p>
              <p className="font-extrabold text-slate-900">₹{shop.pricing.bwSingleA4}</p>
            </div>
            <div className="rounded-xl bg-blue-50 px-3 py-2 text-center">
              <p className="text-[10px] font-semibold uppercase text-blue-700">Color A4</p>
              <p className="font-extrabold text-blue-900">₹{shop.pricing.colorSingleA4}</p>
            </div>
          </div>
        </div>

        <form onSubmit={handleTrackLookup} className="mt-4 flex gap-2 border-t border-slate-100 pt-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={trackQuery}
              onChange={(e) => setTrackQuery(e.target.value)}
              placeholder="Already ordered? Track by Order # (e.g. SP-123456)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-orange-500 focus:bg-white"
            />
          </div>
          <button type="submit" className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white">
            Track
          </button>
        </form>
      </div>

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      <form onSubmit={handleOpenPreview} className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFilesAdded(e.dataTransfer.files);
            }}
            className="rounded-3xl border-2 border-dashed border-orange-300 bg-orange-50/40 p-6 text-center"
          >
            <input ref={fileInputRef} type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => handleFilesAdded(e.target.files)} />
            <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => handleFilesAdded(e.target.files)} />
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-500 text-white shadow-sm">
              <Upload className="h-6 w-6" />
            </div>
            <h2 className="text-base font-bold text-slate-900">Upload PDF or Photos to Print</h2>
            <p className="mt-1 text-xs text-slate-500">
              Max {shop.maxFilesPerOrder} files · {shop.maxFileSizeMb} MB each · Private owner-only vault
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2.5">
              <button type="button" onClick={() => fileInputRef.current?.click()} className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-orange-700">
                <FileText className="h-4 w-4" /> Choose Files
              </button>
              <button type="button" onClick={() => cameraInputRef.current?.click()} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800">
                <Camera className="h-4 w-4 text-orange-600" /> Take Photo
              </button>
              <button
                type="button"
                onClick={() => setIdModeOpen((v) => !v)}
                className="inline-flex items-center gap-2 rounded-xl border border-blue-300 bg-blue-50 px-4 py-2.5 text-sm font-bold text-blue-700 hover:bg-blue-100"
              >
                <Sparkles className="h-4 w-4" />
                ID Card Front+Back → 1 A4
              </button>
            </div>
          </div>

          {/* Smart AI ID Card Front + Back Panel */}
          {idModeOpen && (
            <div className="rounded-3xl border-2 border-blue-200 bg-gradient-to-br from-blue-50 via-white to-orange-50/40 p-5 shadow-md">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-1.5 text-sm font-black text-slate-900">
                    <Sparkles className="h-4 w-4 text-blue-600" />
                    Smart AI ID Card Arranger (Aadhaar / PAN / Voter ID)
                  </h3>
                  <p className="text-[11px] text-slate-600">
                    Auto-crops card edges, removes shadows, sharpens text, and combines BOTH sides on 1 single A4 sheet!
                  </p>
                </div>
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                  100% Free Browser AI
                </span>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="cursor-pointer rounded-2xl border-2 border-dashed border-blue-300 bg-white p-4 text-center hover:border-blue-500">
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => setIdFront(e.target.files?.[0] || null)} />
                  <p className="text-xs font-bold text-slate-800">{idFront ? `✓ Front: ${idFront.name}` : '1. Upload Front Photo *'}</p>
                  {idFrontPreview && <img src={idFrontPreview} alt="Front preview" className="mx-auto mt-2 max-h-20 rounded border" />}
                </label>
                <label className="cursor-pointer rounded-2xl border-2 border-dashed border-orange-300 bg-white p-4 text-center hover:border-orange-500">
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => setIdBack(e.target.files?.[0] || null)} />
                  <p className="text-xs font-bold text-slate-800">{idBack ? `✓ Back: ${idBack.name}` : '2. Upload Back Photo'}</p>
                  {idBackPreview && <img src={idBackPreview} alt="Back preview" className="mx-auto mt-2 max-h-20 rounded border" />}
                </label>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                <select value={idCleanMode} onChange={(e) => setIdCleanMode(e.target.value as DocCleanMode)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold">
                  <option value="color-clean">✨ AI Clean Color (Best)</option>
                  <option value="bw-xerox">🖤 AI Crisp Xerox B&W</option>
                  <option value="original">Original Photo</option>
                </select>
                <select value={idCopiesOnPage} onChange={(e) => setIdCopiesOnPage(Number(e.target.value))} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold">
                  <option value={1}>1 Set on A4</option>
                  <option value={2}>2 Sets on A4</option>
                  <option value={3}>3 Sets on A4</option>
                </select>
                <label className="flex items-center gap-1.5 font-semibold text-slate-700">
                  <input type="checkbox" checked={idAutoCrop} onChange={(e) => setIdAutoCrop(e.target.checked)} />
                  Auto-Crop Card
                </label>
                <button
                  type="button"
                  disabled={!idFront || idProcessing}
                  onClick={handleBuildSmartIdCard}
                  className="btn-shimmer ml-auto inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-bold text-white disabled:opacity-50"
                >
                  {idProcessing ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  {idProcessing ? 'AI Cleaning…' : 'Auto-Clean & Add 1 A4 Page'}
                </button>
              </div>
            </div>
          )}

          {items.map((item, idx) => {
            const calc = totals.breakdown[idx];
            const isPdf = item.meta.mimeType === 'application/pdf';
            return (
              <div key={item.localId} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className={`mt-0.5 flex h-10 w-10 items-center justify-center rounded-xl ${isPdf ? 'bg-rose-50 text-rose-600' : 'bg-blue-50 text-blue-600'}`}>
                      {isPdf ? <FileText className="h-5 w-5" /> : <ImageIcon className="h-5 w-5" />}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">{item.meta.originalName}</p>
                      <p className="text-xs text-slate-500">
                        {formatBytes(item.meta.sizeBytes)} · {item.meta.totalPages}p · {calc?.physicalSheets || 1} sheet(s)
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="mr-1 text-sm font-extrabold text-orange-700">{formatINR(calc?.subtotal || 0)}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setFocusPreviewId(item.localId);
                        setPreviewOpen(true);
                      }}
                      title="Preview how this page looks before printing"
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-100"
                    >
                      <Eye className="h-3.5 w-3.5" /> Preview
                    </button>
                    <button type="button" onClick={() => removeItem(item.localId)} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  <select value={item.meta.colorMode} onChange={(e) => updateItemMeta(item.localId, { colorMode: e.target.value as ColorMode })} className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-semibold">
                    <option value="bw">Black & White</option>
                    <option value="color">Full Color</option>
                  </select>
                  <select value={item.meta.duplex ? 'duplex' : 'single'} onChange={(e) => updateItemMeta(item.localId, { duplex: e.target.value === 'duplex' })} className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-semibold">
                    <option value="single">Single Side</option>
                    <option value="duplex">Duplex (Both)</option>
                  </select>
                  <input type="number" min={1} max={500} value={item.meta.copies} onChange={(e) => updateItemMeta(item.localId, { copies: Math.max(1, parseInt(e.target.value, 10) || 1) })} className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-semibold" placeholder="Copies" />
                  <select value={item.meta.paperSize} onChange={(e) => updateItemMeta(item.localId, { paperSize: e.target.value as PaperSize })} className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-semibold">
                    <option value="A4">A4</option>
                    <option value="Legal">Legal</option>
                    <option value="A3">A3</option>
                  </select>
                  <input value={item.meta.pageRange} onChange={(e) => updateItemMeta(item.localId, { pageRange: e.target.value })} placeholder="all or 1-3,5" className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-semibold" />
                  <select value={`${item.meta.nUp}-${item.meta.orientation}`} onChange={(e) => { const [n, o] = e.target.value.split('-'); updateItemMeta(item.localId, { nUp: Number(n) as NUpOption, orientation: o as Orientation }); }} className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-semibold">
                    <option value="1-portrait">1/p Portrait</option>
                    <option value="1-landscape">1/p Landscape</option>
                    <option value="2-landscape">2/sheet</option>
                    <option value="4-portrait">4/sheet</option>
                  </select>
                </div>
              </div>
            );
          })}

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Your Details</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <input required value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Your Name *" className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-orange-500 focus:bg-white" />
              <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="Phone (optional)" className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-orange-500 focus:bg-white" />
            </div>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Special instructions (e.g. staple top-left)" className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-orange-500 focus:bg-white" />
          </div>
        </div>

        <div>
          <div className="sticky top-24 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Printer className="h-4 w-4 text-orange-600" /> Order Summary
            </h3>
            {nextDiscountTier && items.length > 0 && (
              <div className="mt-3 flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800">
                <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                Add {nextDiscountTier.minSheets - totals.totalSheets} more sheet(s) for {nextDiscountTier.discountPercent}% off!
              </div>
            )}
            <div className="mt-4 space-y-2 border-b border-slate-100 pb-4 text-sm">
              <div className="flex justify-between text-slate-600"><span>Pages / Sheets</span><span className="font-semibold">{totals.totalPages}p / {totals.totalSheets}s</span></div>
              <div className="flex justify-between text-slate-600"><span>Subtotal</span><span className="font-semibold">{formatINR(totals.rawSubtotal)}</span></div>
              {totals.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700"><span>Discount ({totals.discountPercent}%)</span><span className="font-bold">-{formatINR(totals.discountAmount)}</span></div>
              )}
              <div className="flex justify-between pt-2 text-lg font-extrabold text-slate-900">
                <span>Total</span><span className="text-orange-600">{formatINR(totals.totalAmount)}</span>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setPaymentMethod('upi')} className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold ${paymentMethod === 'upi' ? 'border-orange-500 bg-orange-50 text-orange-700' : 'border-slate-200 text-slate-600'}`}>
                <IndianRupee className="h-3.5 w-3.5" /> UPI
              </button>
              <button type="button" onClick={() => setPaymentMethod('cash')} className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold ${paymentMethod === 'cash' ? 'border-orange-500 bg-orange-50 text-orange-700' : 'border-slate-200 text-slate-600'}`}>
                <Banknote className="h-3.5 w-3.5" /> Cash
              </button>
            </div>

            {paymentMethod === 'upi' && shop.upiId && totals.totalAmount > 0 && (
              <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3 text-center">
                {upiQrDataUrl && <img src={upiQrDataUrl} alt="UPI QR" className="mx-auto h-36 w-36 rounded-xl bg-white p-1" />}
                <p className="mt-2 font-mono text-[11px] font-bold text-emerald-800">{shop.upiId}</p>
                {upiUri && <a href={upiUri} className="mt-2 inline-flex rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">Pay via GPay / PhonePe</a>}
                <input value={utrNumber} onChange={(e) => setUtrNumber(e.target.value)} placeholder="Optional UTR after paying" className="mt-2 w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-center text-xs" />
              </div>
            )}

            {shop.expressMode && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
                <Zap className="mt-0.5 h-3.5 w-3.5 shrink-0 fill-amber-500 text-amber-600" />
                <span>
                  <strong>Express Mode ON:</strong> Check your preview next — printing starts <strong>automatically</strong> once you confirm!
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || items.length === 0 || !shop.isOpen}
              className="btn-shimmer mt-5 flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-extrabold text-white disabled:opacity-50"
            >
              {submitting ? <RefreshCw className="h-4 w-4 animate-spin" /> : shop.expressMode ? <Zap className="h-4 w-4 fill-white" /> : <Eye className="h-4 w-4" />}
              {submitting ? 'Starting Print…' : shop.expressMode ? 'Preview & Auto-Print Now' : 'Preview & Confirm Order'}
            </button>
          </div>
        </div>
      </form>

      {/* Pre-Print Live Visual Preview & Confirm Modal */}
      {previewOpen && items.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-3 backdrop-blur-sm sm:p-6">
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div>
                <h3 className="flex items-center gap-2 text-lg font-black text-slate-900">
                  <Eye className="h-5 w-5 text-blue-600" />
                  Pre-Print Preview — Check How It Looks
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Verify layout, color mode ({items.some((x) => x.meta.colorMode === 'color') ? 'Color included' : 'B&W'}), and copies before printing.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPreviewOpen(false);
                  setFocusPreviewId(null);
                }}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {shop.expressMode && (
              <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-xs font-bold text-amber-900">
                <Zap className="h-4 w-4 shrink-0 fill-amber-500 text-amber-600" />
                Express Auto-Print is ON — the moment you click Confirm, the shop printer starts automatically!
              </div>
            )}

            {/* Modal Body: Visual Sheet Previews */}
            <div className="flex-1 space-y-5 overflow-y-auto bg-slate-100 p-4 sm:p-6">
              {(focusPreviewId ? items.filter((x) => x.localId === focusPreviewId) : items).map((it) => {
                const idx = items.findIndex((x) => x.localId === it.localId);
                const calc = totals.breakdown[idx];
                const url = previewUrls[it.localId];
                const isPdf = it.meta.mimeType === 'application/pdf' || it.meta.originalName.toLowerCase().endsWith('.pdf');
                const isBw = it.meta.colorMode === 'bw';
                const isLandscape = it.meta.orientation === 'landscape';

                return (
                  <div key={it.localId} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">{it.meta.originalName}</p>
                        <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] font-bold">
                          <span className={`rounded px-1.5 py-0.5 ${isBw ? 'bg-slate-200 text-slate-800' : 'bg-blue-100 text-blue-700'}`}>
                            {isBw ? 'B&W PRINT' : 'COLOR PRINT'}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">{it.meta.paperSize}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">{it.meta.duplex ? 'DUPLEX' : 'SINGLE SIDE'}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">{it.meta.copies}x COPY</span>
                          <span className="rounded bg-orange-100 px-1.5 py-0.5 text-orange-800">
                            {calc?.physicalSheets || 1} sheet(s) · {formatINR(calc?.subtotal || 0)}
                          </span>
                        </div>
                      </div>
                      {url && (
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> Open Full Tab
                        </a>
                      )}
                    </div>

                    <div className="flex justify-center bg-slate-200/70 p-4">
                      {isPdf && url ? (
                        <iframe
                          src={`${url}#toolbar=0&navpanes=0&view=FitH`}
                          title={`Preview ${it.meta.originalName}`}
                          className="h-[380px] w-full rounded-lg border border-slate-300 bg-white shadow-md"
                        />
                      ) : url ? (
                        <div
                          className={`flex items-center justify-center overflow-hidden rounded-sm border border-slate-300 bg-white p-4 shadow-lg ${
                            isLandscape ? 'aspect-[297/210] w-full max-w-lg' : 'aspect-[210/297] w-full max-w-[300px]'
                          }`}
                        >
                          <img
                            src={url}
                            alt={`Preview ${it.meta.originalName}`}
                            className={`max-h-full max-w-full object-contain ${isBw ? 'grayscale contrast-110' : ''}`}
                          />
                        </div>
                      ) : (
                        <div className="py-10 text-xs text-slate-500">Generating preview…</div>
                      )}
                    </div>
                  </div>
                );
              })}

              {focusPreviewId && items.length > 1 && (
                <button
                  type="button"
                  onClick={() => setFocusPreviewId(null)}
                  className="mx-auto block rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-bold text-slate-700"
                >
                  Show All {items.length} Files
                </button>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-5 py-4">
              <div className="text-xs text-slate-600">
                Total: <strong className="text-lg font-black text-slate-900">{formatINR(totals.totalAmount)}</strong>{' '}
                · {totals.totalSheets} sheet(s) · {paymentMethod.toUpperCase()}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setPreviewOpen(false);
                    setFocusPreviewId(null);
                  }}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  ← Back & Edit
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={submitConfirmedOrder}
                  className="btn-shimmer inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-extrabold text-white disabled:opacity-50"
                >
                  {submitting ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : shop.expressMode ? (
                    <Zap className="h-4 w-4 fill-white" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  {submitting
                    ? 'Sending to Printer…'
                    : shop.expressMode
                    ? 'Looks Good — Confirm & Start Printing!'
                    : 'Looks Good — Confirm & Send Order'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
