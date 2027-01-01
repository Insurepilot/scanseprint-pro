'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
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
} from 'lucide-react';
import {
  ColorMode,
  NUpOption,
  Order,
  OrderFileInput,
  Orientation,
  PaperSize,
  PaymentMethod,
  PricingConfig,
} from '@/lib/types';
import {
  buildUpiUri,
  calculateOrderTotals,
  formatBytes,
  formatINR,
} from '@/lib/pricing';
import { countPdfPagesClient } from '@/lib/pdf-utils';
import { useLang } from '@/components/LangContext';
import { OrderStatusBadge, PaymentStatusBadge } from '@/components/StatusBadge';

interface PublicShop {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  phone: string;
  address: string;
  upiId: string;
  isOpen: boolean;
  openHours: string;
  requirePickupPin: boolean;
  maxFilesPerOrder: number;
  maxFileSizeMb: number;
  pricing: PricingConfig;
}

interface PendingFile {
  localId: string;
  file: File;
  meta: OrderFileInput;
}

export default function CustomerUploadPage() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug || 'demo-cyber-cafe';
  const { t } = useLang();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [shop, setShop] = useState<PublicShop | null>(null);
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

  // Fetch shop details
  useEffect(() => {
    let alive = true;
    setLoadingShop(true);
    fetch(`/api/shop/${encodeURIComponent(slug)}`)
      .then((r) => {
        if (!r.ok) throw new Error('Shop not found');
        return r.json();
      })
      .then((data: PublicShop) => {
        if (alive) {
          setShop(data);
          setLoadingShop(false);
        }
      })
      .catch((e) => {
        if (alive) {
          setError(e.message || 'Unable to load shop');
          setLoadingShop(false);
        }
      });
    return () => {
      alive = false;
    };
  }, [slug]);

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

  // Next bulk discount hint
  const nextDiscountTier = useMemo(() => {
    if (!shop || !shop.pricing.bulkDiscounts?.length) return null;
    const sorted = [...shop.pricing.bulkDiscounts].sort(
      (a, b) => a.minSheets - b.minSheets
    );
    return sorted.find((tier) => tier.minSheets > totals.totalSheets) || null;
  }, [shop, totals.totalSheets]);

  // UPI deep link & QR code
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

  // Real-time SSE tracking for submitted order
  useEffect(() => {
    if (!activeOrder) return;
    const es = new EventSource('/api/events');
    es.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (
          (msg.type === 'order_updated' || msg.type === 'files_purged') &&
          msg.orderId === activeOrder.id
        ) {
          if (msg.data) {
            setActiveOrder(msg.data as Order);
          } else {
            fetch(`/api/orders/${activeOrder.id}`)
              .then((r) => r.json())
              .then((d) => d.order && setActiveOrder(d.order));
          }
        }
      } catch {
        // ignore parse errors
      }
    };
    return () => es.close();
  }, [activeOrder]);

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
        setError(`${file.name} is larger than ${shop.maxFileSizeMb} MB.`);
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

  async function handleSubmitOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!shop || items.length === 0) {
      setError(t('Please upload at least 1 file.', 'कृपया कम से कम 1 फाइल अपलोड करें।'));
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('shopSlug', shop.slug);
      fd.append('customerName', customerName || 'Walk-in Customer');
      fd.append('customerPhone', customerPhone);
      fd.append('notes', notes);
      fd.append('paymentMethod', paymentMethod);
      fd.append('utrNumber', utrNumber);
      fd.append('filesMeta', JSON.stringify(items.map((x) => x.meta)));
      items.forEach((x) => fd.append('files', x.file));

      const res = await fetch('/api/orders', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to place order');

      setActiveOrder(data.order as Order);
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
    if (!trackQuery.trim()) return;
    setError('');
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(trackQuery.trim())}`);
      const data = await res.json();
      if (!res.ok) throw new Error('Order not found. Check Order # (e.g. SP-1001).');
      setActiveOrder(data.order as Order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order not found');
    }
  }

  async function submitUtrAfterOrder() {
    if (!activeOrder || !utrNumber.trim()) return;
    const res = await fetch(`/api/orders/${activeOrder.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ utrNumber: utrNumber.trim() }),
    });
    const data = await res.json();
    if (res.ok && data.order) {
      setActiveOrder(data.order);
      setUtrNumber('');
    }
  }

  if (loadingShop) {
    return (
      <div className="mx-auto flex max-w-2xl items-center justify-center px-4 py-20 text-slate-500">
        <RefreshCw className="mr-2 h-5 w-5 animate-spin text-brand-600" />
        Loading print shop…
      </div>
    );
  }

  if (!shop) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <AlertCircle className="mx-auto h-10 w-10 text-rose-500" />
        <h2 className="mt-3 text-lg font-bold text-slate-900">Shop not found</h2>
        <p className="mt-1 text-sm text-slate-600">{error}</p>
      </div>
    );
  }

  // Order Live Tracker View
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

    const upiLinkForOrder =
      shop.upiId && activeOrder.paymentStatus !== 'paid'
        ? buildUpiUri({
            upiId: shop.upiId,
            shopName: shop.name,
            amount: activeOrder.totalAmount,
            note: activeOrder.orderNo,
          })
        : '';

    return (
      <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {t('Live Order Tracker', 'लाइव ऑर्डर ट्रैकर')}
              </div>
              <div className="mt-2 flex items-center gap-2">
                <h1 className="text-2xl font-extrabold text-slate-900">
                  {activeOrder.orderNo}
                </h1>
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(activeOrder.orderNo);
                    setCopiedOrderNo(true);
                    setTimeout(() => setCopiedOrderNo(false), 1800);
                  }}
                  className="rounded-md bg-slate-100 p-1.5 text-slate-600 hover:bg-slate-200"
                  title="Copy Order #"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                {copiedOrderNo && (
                  <span className="text-xs font-semibold text-emerald-600">Copied!</span>
                )}
              </div>
              <p className="text-sm text-slate-500">{shop.name}</p>
            </div>

            <div className="rounded-2xl border-2 border-dashed border-brand-300 bg-brand-50 px-4 py-2.5 text-center">
              <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-brand-700">
                <KeyRound className="h-3 w-3" />
                {t('Pickup PIN', 'पिकअप पिन')}
              </div>
              <div className="text-2xl font-black tracking-widest text-brand-900">
                {activeOrder.pickupPin}
              </div>
            </div>
          </div>

          {/* Stepper */}
          <div className="my-6">
            {activeOrder.status === 'cancelled' ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-semibold text-rose-700">
                {t('This order was cancelled.', 'यह ऑर्डर रद्द कर दिया गया था।')}
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-2">
                {steps.map((s, idx) => {
                  const done = idx <= currentIdx;
                  return (
                    <div key={s.key} className="text-center">
                      <div
                        className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition ${
                          done
                            ? 'bg-brand-600 text-white shadow-sm'
                            : 'bg-slate-100 text-slate-400'
                        }`}
                      >
                        {idx + 1}
                      </div>
                      <p
                        className={`mt-1.5 text-[11px] font-semibold ${
                          done ? 'text-slate-900' : 'text-slate-400'
                        }`}
                      >
                        {s.label}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Badges + Summary */}
          <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-slate-50 p-4">
            <OrderStatusBadge status={activeOrder.status} />
            <PaymentStatusBadge status={activeOrder.paymentStatus} />
            <span className="ml-auto text-lg font-extrabold text-slate-900">
              {formatINR(activeOrder.totalAmount)}
            </span>
          </div>

          {/* If unpaid UPI, offer quick pay + UTR */}
          {activeOrder.paymentMethod === 'upi' &&
            activeOrder.paymentStatus !== 'paid' &&
            activeOrder.status !== 'cancelled' && (
              <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-xs font-semibold text-amber-900">
                  {t(
                    'Complete direct UPI payment to speed up printing:',
                    'जल्दी प्रिंट के लिए UPI पेमेंट पूरा करें:'
                  )}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {upiLinkForOrder && (
                    <a
                      href={upiLinkForOrder}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <IndianRupee className="h-3.5 w-3.5" />
                      Pay {formatINR(activeOrder.totalAmount)} via UPI
                    </a>
                  )}
                  <input
                    value={utrNumber}
                    onChange={(e) => setUtrNumber(e.target.value)}
                    placeholder="Enter 12-digit UTR (optional)"
                    className="flex-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-brand-500"
                  />
                  <button
                    onClick={submitUtrAfterOrder}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    Submit UTR
                  </button>
                </div>
              </div>
            )}

          {/* Privacy guarantee */}
          <div className="mt-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-800">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
            {activeOrder.filesPurgedAt
              ? t(
                  'Your documents have been securely wiped from the server for privacy.',
                  'आपकी प्राइवेसी के लिए दस्तावेज़ सर्वर से सुरक्षित रूप से डिलीट कर दिए गए हैं।'
                )
              : t(
                  'Files are locked with AES-256-GCM and auto-wiped immediately after pickup (or max 24h).',
                  'आपकी फाइलें AES-256-GCM से सुरक्षित हैं और पिकअप के तुरंत बाद डिलीट हो जाएंगी।'
                )}
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              onClick={() => setActiveOrder(null)}
              className="flex-1 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-brand-700"
            >
              {t('Place Another Print Order', 'नया प्रिंट ऑर्डर दें')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
      {/* Shop Header Card */}
      <div className="mb-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
                {shop.name}
              </h1>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  shop.isOpen
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-rose-100 text-rose-700'
                }`}
              >
                {shop.isOpen ? t('OPEN', 'खुला है') : t('CLOSED', 'बंद है')}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-600">{shop.tagline}</p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
              <Clock className="h-3.5 w-3.5" /> {shop.openHours} · {shop.address}
            </p>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <div className="rounded-xl bg-slate-50 px-3 py-2 text-center">
              <p className="text-[10px] font-semibold uppercase text-slate-500">B&W A4</p>
              <p className="font-extrabold text-slate-900">
                ₹{shop.pricing.bwSingleA4}
                <span className="font-normal text-slate-400"> / ₹{shop.pricing.bwDuplexA4} dup</span>
              </p>
            </div>
            <div className="rounded-xl bg-brand-50 px-3 py-2 text-center">
              <p className="text-[10px] font-semibold uppercase text-brand-700">Color A4</p>
              <p className="font-extrabold text-brand-900">
                ₹{shop.pricing.colorSingleA4}
                <span className="font-normal text-brand-500"> / ₹{shop.pricing.colorDuplexA4} dup</span>
              </p>
            </div>
          </div>
        </div>

        {/* Track existing order bar */}
        <form onSubmit={handleTrackLookup} className="mt-4 flex gap-2 border-t border-slate-100 pt-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={trackQuery}
              onChange={(e) => setTrackQuery(e.target.value)}
              placeholder={t(
                'Already ordered? Track by Order # (e.g. SP-1001)',
                'पहले ऑर्डर किया है? Order # डालकर ट्रैक करें (जैसे SP-1001)'
              )}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-brand-500 focus:bg-white"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            {t('Track', 'ट्रैक')}
          </button>
        </form>
      </div>

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      <form onSubmit={handleSubmitOrder} className="grid gap-6 lg:grid-cols-3">
        {/* Left column: Upload & file settings */}
        <div className="space-y-4 lg:col-span-2">
          {/* Dropzone */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFilesAdded(e.dataTransfer.files);
            }}
            className="rounded-3xl border-2 border-dashed border-brand-300 bg-brand-50/40 p-6 text-center transition hover:border-brand-500"
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="application/pdf,image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => handleFilesAdded(e.target.files)}
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handleFilesAdded(e.target.files)}
            />

            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-sm">
              <Upload className="h-6 w-6" />
            </div>
            <h2 className="text-base font-bold text-slate-900">
              {t('Upload PDF or Photos to Print', 'प्रिंट करने के लिए PDF या फोटो अपलोड करें')}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {t(
                `Up to ${shop.maxFilesPerOrder} files · Max ${shop.maxFileSizeMb} MB each · Auto AES-256-GCM encrypted`,
                `अधिकतम ${shop.maxFilesPerOrder} फाइल · ${shop.maxFileSizeMb} MB प्रति फाइल · AES-256-GCM सुरक्षित`
              )}
            </p>

            <div className="mt-4 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-brand-700"
              >
                <FileText className="h-4 w-4" />
                {t('Choose Files', 'फाइल चुनें')}
              </button>
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-50"
              >
                <Camera className="h-4 w-4 text-brand-600" />
                {t('Take Photo', 'कैमरा से लें')}
              </button>
            </div>
          </div>

          {/* File Cards */}
          {items.map((item, idx) => {
            const calc = totals.breakdown[idx];
            const isPdf = item.meta.mimeType === 'application/pdf';
            return (
              <div
                key={item.localId}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div
                      className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        isPdf ? 'bg-rose-50 text-rose-600' : 'bg-indigo-50 text-indigo-600'
                      }`}
                    >
                      {isPdf ? (
                        <FileText className="h-5 w-5" />
                      ) : (
                        <ImageIcon className="h-5 w-5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">
                        {item.meta.originalName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {formatBytes(item.meta.sizeBytes)} · {item.meta.totalPages} page(s) detected
                        {calc ? ` · ${calc.physicalSheets} sheet(s)` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-extrabold text-brand-700">
                      {formatINR(calc?.subtotal || 0)}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeItem(item.localId)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Options Grid */}
                <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                      {t('Color', 'रंग')}
                    </label>
                    <select
                      value={item.meta.colorMode}
                      onChange={(e) =>
                        updateItemMeta(item.localId, {
                          colorMode: e.target.value as ColorMode,
                        })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-brand-500"
                    >
                      <option value="bw">Black & White</option>
                      <option value="color">Full Color</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                      {t('Sides', 'साइड')}
                    </label>
                    <select
                      value={item.meta.duplex ? 'duplex' : 'single'}
                      onChange={(e) =>
                        updateItemMeta(item.localId, {
                          duplex: e.target.value === 'duplex',
                        })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-brand-500"
                    >
                      <option value="single">Single Side</option>
                      <option value="duplex">Both Sides (Duplex)</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                      {t('Copies', 'कॉपी')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={item.meta.copies}
                      onChange={(e) =>
                        updateItemMeta(item.localId, {
                          copies: Math.max(1, parseInt(e.target.value, 10) || 1),
                        })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-brand-500"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                      {t('Paper Size', 'पेपर साइज़')}
                    </label>
                    <select
                      value={item.meta.paperSize}
                      onChange={(e) =>
                        updateItemMeta(item.localId, {
                          paperSize: e.target.value as PaperSize,
                        })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-brand-500"
                    >
                      <option value="A4">A4 (Standard)</option>
                      <option value="Legal">Legal (+{Math.round((shop.pricing.legalMultiplier - 1) * 100)}%)</option>
                      <option value="A3">A3 Large ({shop.pricing.a3Multiplier}x)</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                      {t('Page Range', 'पेज रेंज')}
                    </label>
                    <input
                      value={item.meta.pageRange}
                      onChange={(e) =>
                        updateItemMeta(item.localId, { pageRange: e.target.value })
                      }
                      placeholder="all or 1-3,5"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-brand-500"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                      {t('Layout / N-up', 'पेज प्रति शीट')}
                    </label>
                    <select
                      value={`${item.meta.nUp}-${item.meta.orientation}`}
                      onChange={(e) => {
                        const [n, o] = e.target.value.split('-');
                        updateItemMeta(item.localId, {
                          nUp: Number(n) as NUpOption,
                          orientation: o as Orientation,
                        });
                      }}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-brand-500"
                    >
                      <option value="1-portrait">1/page · Portrait</option>
                      <option value="1-landscape">1/page · Landscape</option>
                      <option value="2-landscape">2/sheet (Saver)</option>
                      <option value="4-portrait">4/sheet (Micro)</option>
                    </select>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Customer details */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="mb-3 text-sm font-bold text-slate-900">
              {t('Customer Details', 'कस्टमर की जानकारी')}
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder={t('Your Name *', 'आपका नाम *')}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:bg-white"
              />
              <input
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder={t('Phone / WhatsApp (optional)', 'मोबाइल नंबर (वैकल्पिक)')}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:bg-white"
              />
            </div>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t(
                'Special instructions (e.g., staple top-left, glossy sheet)',
                'कोई खास निर्देश (जैसे स्टेपल, ग्लॉसी पेपर)'
              )}
              className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-brand-500 focus:bg-white"
            />
          </div>
        </div>

        {/* Right column: Checkout Summary & Payment */}
        <div className="space-y-4">
          <div className="sticky top-24 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Printer className="h-4 w-4 text-brand-600" />
              {t('Order Summary', 'ऑर्डर सारांश')}
            </h3>

            {/* Next Bulk Discount Hint */}
            {nextDiscountTier && items.length > 0 && (
              <div className="mt-3 flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                Add {nextDiscountTier.minSheets - totals.totalSheets} more sheet(s) to unlock{' '}
                {nextDiscountTier.discountPercent}% bulk discount!
              </div>
            )}

            <div className="mt-4 space-y-2 border-b border-slate-100 pb-4 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>{t('Files', 'फाइलें')}</span>
                <span className="font-semibold text-slate-900">{items.length}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>{t('Total Pages / Sheets', 'पेज / शीट')}</span>
                <span className="font-semibold text-slate-900">
                  {totals.totalPages}p / {totals.totalSheets}s
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>{t('Subtotal', 'सबटोटल')}</span>
                <span className="font-semibold text-slate-900">
                  {formatINR(totals.rawSubtotal)}
                </span>
              </div>
              {totals.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Bulk Discount ({totals.discountPercent}%)</span>
                  <span className="font-bold">-{formatINR(totals.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between pt-2 text-lg font-extrabold text-slate-900">
                <span>{t('Total Payable', 'कुल राशि')}</span>
                <span className="text-brand-700">{formatINR(totals.totalAmount)}</span>
              </div>
            </div>

            {/* Payment Method */}
            <div className="mt-4">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                {t('Payment Method (0% fee)', 'पेमेंट माध्यम (0% चार्ज)')}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('upi')}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                    paymentMethod === 'upi'
                      ? 'border-brand-600 bg-brand-50 text-brand-700'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <IndianRupee className="h-3.5 w-3.5" />
                  Direct UPI
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod('cash')}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                    paymentMethod === 'cash'
                      ? 'border-brand-600 bg-brand-50 text-brand-700'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Banknote className="h-3.5 w-3.5" />
                  Cash
                </button>
              </div>
            </div>

            {/* Dynamic UPI QR Box */}
            {paymentMethod === 'upi' && shop.upiId && totals.totalAmount > 0 && (
              <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3 text-center">
                {upiQrDataUrl && (
                  <img
                    src={upiQrDataUrl}
                    alt="UPI Payment QR"
                    className="mx-auto h-36 w-36 rounded-xl border border-white bg-white p-1 shadow-sm"
                  />
                )}
                <p className="mt-2 text-[11px] font-semibold text-emerald-800">
                  UPI ID: <span className="font-mono">{shop.upiId}</span>
                </p>
                {upiUri && (
                  <a
                    href={upiUri}
                    className="mt-2 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    Open GPay / PhonePe / Paytm
                  </a>
                )}
                <input
                  value={utrNumber}
                  onChange={(e) => setUtrNumber(e.target.value)}
                  placeholder="Optional UTR / Ref # after paying"
                  className="mt-2 w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-center text-xs outline-none focus:border-emerald-500"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || items.length === 0 || !shop.isOpen}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-brand-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-brand-600/20 transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  Encrypting & Sending…
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" />
                  {t('Send Secure Print Order', 'सुरक्षित प्रिंट ऑर्डर भेजें')}
                </>
              )}
            </button>

            <p className="mt-3 text-center text-[10px] leading-relaxed text-slate-500">
              {t(
                'Protected with AES-256-GCM encryption. Auto-deleted on pickup or within 24 hours.',
                'AES-256-GCM से सुरक्षित। पिकअप पर या 24 घंटे में अपने आप डिलीट।'
              )}
            </p>
          </div>
        </div>
      </form>
    </div>
  );
}
