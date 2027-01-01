'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Printer,
  BarChart3,
  QrCode,
  MonitorSmartphone,
  Settings,
  ShieldCheck,
  Search,
  Volume2,
  VolumeX,
  CheckCircle2,
  Trash2,
  Download,
  ExternalLink,
  AlertTriangle,
  RefreshCw,
  KeyRound,
  Lock,
  IndianRupee,
  FileText,
  Sparkles,
  Power,
  X,
} from 'lucide-react';
import { Order, OrderStatus, Shop, PrivacyAuditLog } from '@/lib/types';
import { formatBytes, formatINR } from '@/lib/pricing';
import { OrderStatusBadge, PaymentStatusBadge } from '@/components/StatusBadge';
import { playNewOrderChime } from '@/components/SoundAlert';
import { useLang } from '@/components/LangContext';

type Tab = 'orders' | 'analytics' | 'qr' | 'agent' | 'settings' | 'privacy';

interface PublicAgent {
  id: string;
  deviceName: string;
  printers: string[];
  printerMap: { bw: string; color: string; a3: string; legal: string };
  paused: boolean;
  appVersion: string;
  lastSeenAt: string;
  online: boolean;
}

interface AnalyticsData {
  todayRevenue: number;
  todayOrders: number;
  totalRevenue: number;
  totalOrders: number;
  totalPages: number;
  totalBwSheets: number;
  totalColorSheets: number;
  upiRevenue: number;
  cashRevenue: number;
  queuedCount: number;
  pendingPayCount: number;
  activeEncryptedFiles: number;
  purgedFilesCount: number;
  dailySeries: Array<{ date: string; revenue: number; orders: number }>;
  stock: Shop['stock'];
  lowPaperAlert: boolean;
  lowInkAlert: boolean;
}

export default function DashboardPage() {
  const { t } = useLang();
  const [tab, setTab] = useState<Tab>('orders');
  const [shop, setShop] = useState<Shop | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [auditLogs, setAuditLogs] = useState<PrivacyAuditLog[]>([]);
  const [agents, setAgents] = useState<PublicAgent[]>([]);

  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [soundOn, setSoundOn] = useState(true);
  const [sseConnected, setSseConnected] = useState(false);
  const [toast, setToast] = useState('');

  // Pairing code state
  const [pairingCode, setPairingCode] = useState<{ code: string; expiresAt: string } | null>(null);

  // PIN verification modal
  const [pinModalOrder, setPinModalOrder] = useState<Order | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  // QR standee image
  const [shopQrUrl, setShopQrUrl] = useState('');
  const [appOrigin, setAppOrigin] = useState('http://localhost:3000');

  // Editable settings form copy
  const [settingsDraft, setSettingsDraft] = useState<Shop | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  }, []);

  const fetchAll = useCallback(async () => {
    try {
      const [shopRes, ordersRes, analyticsRes] = await Promise.all([
        fetch('/api/shop/settings'),
        fetch(`/api/orders?status=${encodeURIComponent(statusFilter)}&search=${encodeURIComponent(search)}`),
        fetch('/api/analytics'),
      ]);
      if (shopRes.ok) {
        const s = (await shopRes.json()) as Shop;
        setShop(s);
        setSettingsDraft((prev) => prev || s);
      }
      if (ordersRes.ok) {
        const d = await ordersRes.json();
        setOrders(d.orders || []);
      }
      if (analyticsRes.ok) {
        const a = await analyticsRes.json();
        setAnalytics(a.analytics);
        setAuditLogs(a.auditLogs || []);
        setAgents(a.agents || []);
      }
    } catch {
      // ignore transient errors
    }
  }, [statusFilter, search]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setAppOrigin(window.location.origin);
    }
    fetchAll();
  }, [fetchAll]);

  // Real-time SSE listener
  useEffect(() => {
    const es = new EventSource('/api/events');
    es.onopen = () => setSseConnected(true);
    es.onerror = () => setSseConnected(false);
    es.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.type === 'order_created') {
          if (soundOn) playNewOrderChime();
          showToast(`New print order ${msg.orderNo || ''} arrived!`);
          fetchAll();
        } else if (
          msg.type === 'order_updated' ||
          msg.type === 'files_purged' ||
          msg.type === 'agent_updated' ||
          msg.type === 'shop_updated'
        ) {
          fetchAll();
        }
      } catch {
        // ignore
      }
    };
    return () => {
      es.close();
      setSseConnected(false);
    };
  }, [fetchAll, soundOn, showToast]);

  // Build shop counter QR
  const publicShopUrl = useMemo(() => {
    const slug = shop?.slug || 'demo-cyber-cafe';
    return `${appOrigin}/s/${slug}`;
  }, [appOrigin, shop?.slug]);

  useEffect(() => {
    QRCode.toDataURL(publicShopUrl, { width: 320, margin: 1 })
      .then(setShopQrUrl)
      .catch(() => setShopQrUrl(''));
  }, [publicShopUrl]);

  async function patchOrder(
    orderId: string,
    payload: { status?: OrderStatus; paymentStatus?: string; verifyPin?: string }
  ) {
    const res = await fetch(`/api/orders/${orderId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Action failed');
      return { ok: false, error: data.error };
    }
    fetchAll();
    return { ok: true };
  }

  function handleCollectClick(order: Order) {
    if (shop?.requirePickupPin) {
      setPinModalOrder(order);
      setPinInput('');
      setPinError('');
    } else {
      patchOrder(order.id, { status: 'collected' });
      showToast(`Order ${order.orderNo} collected & files wiped!`);
    }
  }

  async function confirmCollectWithPin(e: React.FormEvent) {
    e.preventDefault();
    if (!pinModalOrder) return;
    const res = await patchOrder(pinModalOrder.id, {
      status: 'collected',
      verifyPin: pinInput,
    });
    if (!res.ok) {
      setPinError(res.error || 'Wrong PIN');
      return;
    }
    showToast(`PIN verified! ${pinModalOrder.orderNo} collected & files wiped.`);
    setPinModalOrder(null);
  }

  async function handleManualPurgeOrder(order: Order) {
    const res = await fetch(`/api/orders/${order.id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast(`Encrypted files wiped for ${order.orderNo}.`);
      fetchAll();
    }
  }

  async function handleRunGlobalCleanup() {
    const res = await fetch('/api/cleanup', {
      method: 'POST',
      headers: { 'x-dashboard-trigger': '1' },
    });
    const data = await res.json();
    if (res.ok) {
      showToast(
        `Cleanup done: ${data.deletedFiles} expired file(s) purged across ${data.purgedOrders} order(s).`
      );
      fetchAll();
    }
  }

  async function generatePairing() {
    const res = await fetch('/api/agent/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'generate', shopId: shop?.id }),
    });
    const data = await res.json();
    if (res.ok) {
      setPairingCode(data);
      showToast('6-digit agent pairing code ready (expires in 10 mins).');
    }
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!settingsDraft) return;
    setSavingSettings(true);
    const res = await fetch('/api/shop/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settingsDraft),
    });
    setSavingSettings(false);
    if (res.ok) {
      const updated = (await res.json()) as Shop;
      setShop(updated);
      setSettingsDraft(updated);
      showToast('Shop settings saved!');
    }
  }

  async function toggleShopOpen() {
    if (!shop) return;
    const res = await fetch('/api/shop/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isOpen: !shop.isOpen }),
    });
    if (res.ok) {
      const updated = (await res.json()) as Shop;
      setShop(updated);
      setSettingsDraft(updated);
      showToast(updated.isOpen ? 'Shop is now OPEN' : 'Shop is now CLOSED');
    }
  }

  const maxDailyRev = useMemo(() => {
    const vals = analytics?.dailySeries.map((d) => d.revenue) || [1];
    return Math.max(10, ...vals);
  }, [analytics]);

  const tabs: Array<{ key: Tab; label: string; icon: React.ElementType }> = [
    { key: 'orders', label: t('Orders Queue', 'ऑर्डर कतार'), icon: Printer },
    { key: 'analytics', label: t('Analytics & Stock', 'एनालिटिक्स'), icon: BarChart3 },
    { key: 'qr', label: t('Counter QR', 'QR पोस्टर'), icon: QrCode },
    { key: 'agent', label: t('Print Agent', 'प्रिंट एजेंट'), icon: MonitorSmartphone },
    { key: 'settings', label: t('Settings', 'सेटिंग्स'), icon: Settings },
    { key: 'privacy', label: t('Privacy & Vault', 'प्राइवेसी लॉग'), icon: ShieldCheck },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-xs font-semibold text-white shadow-xl">
          <Sparkles className="h-4 w-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {/* Top Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-extrabold text-slate-900">
              {shop?.name || 'Shop Command Center'}
            </h1>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                sseConnected
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-amber-50 text-amber-700'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  sseConnected ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {sseConnected ? 'Live Sync ON' : 'Reconnecting…'}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Today: <strong className="text-slate-900">{formatINR(analytics?.todayRevenue || 0)}</strong> ·{' '}
            {analytics?.todayOrders || 0} orders · {analytics?.queuedCount || 0} in queue
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setSoundOn((s) => !s)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              soundOn
                ? 'border-brand-200 bg-brand-50 text-brand-700'
                : 'border-slate-200 bg-white text-slate-500'
            }`}
          >
            {soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            {soundOn ? 'Chime ON' : 'Muted'}
          </button>

          <button
            onClick={toggleShopOpen}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
              shop?.isOpen
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-rose-600 text-white hover:bg-rose-700'
            }`}
          >
            <Power className="h-3.5 w-3.5" />
            {shop?.isOpen ? 'Shop OPEN' : 'Shop CLOSED'}
          </button>

          <button
            onClick={fetchAll}
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
            title="Refresh"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Low Stock Alert Strip */}
      {(analytics?.lowPaperAlert || analytics?.lowInkAlert) && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-800">
          <AlertTriangle className="h-4 w-4 text-amber-600" />
          <span>Low stock alert:</span>
          {analytics.lowPaperAlert && <span>Refill A4/A3 paper trays soon.</span>}
          {analytics.lowInkAlert && <span>B&W toner or Color ink running low.</span>}
        </div>
      )}

      {/* Tab Bar */}
      <div className="mb-5 flex gap-1.5 overflow-x-auto pb-1">
        {tabs.map((tb) => {
          const Icon = tb.icon;
          const active = tab === tb.key;
          return (
            <button
              key={tb.key}
              onClick={() => setTab(tb.key)}
              className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                active
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tb.label}
              {tb.key === 'orders' && (analytics?.queuedCount || 0) > 0 && (
                <span className="ml-1 rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-black text-slate-900">
                  {analytics?.queuedCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: ORDERS QUEUE */}
      {tab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Order #, Customer, Phone, File, PIN…"
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs outline-none focus:border-brand-500"
              />
            </div>
            {['all', 'pending_payment', 'queued', 'printing', 'printed', 'collected'].map((f) => (
              <button
                key={f}
                onClick={() => setStatusFilter(f)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                  statusFilter === f
                    ? 'bg-brand-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {f.replace('_', ' ')}
              </button>
            ))}
          </div>

          {orders.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
              No matching orders found. Scan your counter QR to create a test order!
            </div>
          ) : (
            <div className="grid gap-3">
              {orders.map((order) => (
                <div
                  key={order.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-black text-slate-900">
                          {order.orderNo}
                        </span>
                        <OrderStatusBadge status={order.status} />
                        <PaymentStatusBadge status={order.paymentStatus} />
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                          <KeyRound className="h-3 w-3 text-brand-600" />
                          PIN: {order.pickupPin}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-slate-800">
                        {order.customerName}
                        {order.customerPhone ? ` · ${order.customerPhone}` : ''}
                      </p>
                      <p className="text-xs text-slate-500">
                        {new Date(order.createdAt).toLocaleString('en-IN')} ·{' '}
                        {order.paymentMethod.toUpperCase()}
                        {order.utrNumber ? ` · UTR: ${order.utrNumber}` : ''} ·{' '}
                        {order.totalPages}p / {order.totalSheets}s
                      </p>
                      {order.notes && (
                        <p className="mt-1 rounded-lg bg-amber-50 px-2.5 py-1 text-xs text-amber-800">
                          Note: {order.notes}
                        </p>
                      )}
                    </div>

                    <div className="text-right">
                      <p className="text-xl font-black text-slate-900">
                        {formatINR(order.totalAmount)}
                      </p>
                      {order.discountAmount > 0 && (
                        <p className="text-[11px] font-semibold text-emerald-600">
                          -{order.discountPercent}% bulk applied
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Files list */}
                  <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3">
                    {order.files.map((f) => (
                      <div
                        key={f.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <FileText className="h-4 w-4 shrink-0 text-slate-500" />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-800">
                              {f.originalName}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {f.colorMode === 'color' ? 'Color' : 'B&W'} · {f.paperSize} ·{' '}
                              {f.duplex ? 'Duplex' : 'Single'} · {f.copies}x · Pages:{' '}
                              {f.pageRange || 'all'} · {f.nUp}/sheet · {formatBytes(f.sizeBytes)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {f.hasBlob && !f.deletedAt ? (
                            <>
                              <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                                <Lock className="h-2.5 w-2.5" />
                                AES-256
                              </span>
                              <a
                                href={`/api/orders/${order.id}/files/${f.id}?inline=1`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                <ExternalLink className="h-3 w-3" />
                                Preview
                              </a>
                              <a
                                href={`/api/orders/${order.id}/files/${f.id}`}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                              >
                                <Download className="h-3 w-3" />
                                Print/DL
                              </a>
                            </>
                          ) : (
                            <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                              {f.deletedAt ? 'Purged for privacy' : 'Demo metadata'}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Action Buttons */}
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                    {order.paymentStatus !== 'paid' && order.status !== 'cancelled' && (
                      <button
                        onClick={() => patchOrder(order.id, { paymentStatus: 'paid' })}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <IndianRupee className="h-3.5 w-3.5" />
                        Confirm Paid
                      </button>
                    )}

                    {order.status === 'queued' && (
                      <button
                        onClick={() => patchOrder(order.id, { status: 'printing' })}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Start Printing
                      </button>
                    )}

                    {(order.status === 'queued' || order.status === 'printing') && (
                      <button
                        onClick={() => patchOrder(order.id, { status: 'printed' })}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Mark Ready
                      </button>
                    )}

                    {order.status !== 'collected' && order.status !== 'cancelled' && (
                      <button
                        onClick={() => handleCollectClick(order)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        Collected & Wipe
                      </button>
                    )}

                    {order.files.some((f) => f.hasBlob && !f.deletedAt) && (
                      <button
                        onClick={() => handleManualPurgeOrder(order)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Wipe Files
                      </button>
                    )}

                    {order.status !== 'cancelled' && order.status !== 'collected' && (
                      <button
                        onClick={() => patchOrder(order.id, { status: 'cancelled' })}
                        className="ml-auto text-xs font-semibold text-slate-400 hover:text-rose-600"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ANALYTICS & STOCK */}
      {tab === 'analytics' && analytics && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-semibold text-slate-500">Total Revenue</p>
              <p className="mt-1 text-2xl font-black text-slate-900">
                {formatINR(analytics.totalRevenue)}
              </p>
              <p className="mt-1 text-xs text-emerald-600">
                UPI: {formatINR(analytics.upiRevenue)} · Cash: {formatINR(analytics.cashRevenue)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-semibold text-slate-500">Total Pages Printed</p>
              <p className="mt-1 text-2xl font-black text-slate-900">{analytics.totalPages}</p>
              <p className="mt-1 text-xs text-slate-500">
                B&W: {analytics.totalBwSheets}s · Color: {analytics.totalColorSheets}s
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-semibold text-slate-500">Active Encrypted Files</p>
              <p className="mt-1 text-2xl font-black text-indigo-700">
                {analytics.activeEncryptedFiles}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {analytics.purgedFilesCount} auto-purged for privacy
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-semibold text-slate-500">Pending Payment</p>
              <p className="mt-1 text-2xl font-black text-amber-600">
                {analytics.pendingPayCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">Orders awaiting verify/cash</p>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* 7-day bar chart */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-bold text-slate-900">Last 7 Days Revenue</h3>
              <div className="mt-6 flex h-44 items-end gap-3">
                {analytics.dailySeries.map((d) => {
                  const pct = Math.max(6, Math.round((d.revenue / maxDailyRev) * 100));
                  return (
                    <div key={d.date} className="flex flex-1 flex-col items-center gap-1.5">
                      <span className="text-[10px] font-bold text-slate-600">
                        {d.revenue > 0 ? `₹${d.revenue}` : ''}
                      </span>
                      <div
                        className="w-full rounded-t-lg bg-gradient-to-t from-brand-600 to-indigo-500 transition-all"
                        style={{ height: `${pct}%` }}
                      />
                      <span className="text-[11px] font-semibold text-slate-500">{d.date}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Paper & Ink Stock */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h3 className="mb-4 text-sm font-bold text-slate-900">
                Paper & Ink Inventory (Auto-tracked)
              </h3>
              <div className="space-y-4">
                {[
                  { label: 'A4 Sheets', value: `${analytics.stock.a4Sheets} sheets`, pct: Math.min(100, (analytics.stock.a4Sheets / 500) * 100), low: analytics.stock.a4Sheets <= analytics.stock.lowPaperThreshold },
                  { label: 'A3 Sheets', value: `${analytics.stock.a3Sheets} sheets`, pct: Math.min(100, (analytics.stock.a3Sheets / 200) * 100), low: analytics.stock.a3Sheets <= 25 },
                  { label: 'Legal Sheets', value: `${analytics.stock.legalSheets} sheets`, pct: Math.min(100, (analytics.stock.legalSheets / 250) * 100), low: analytics.stock.legalSheets <= 30 },
                  { label: 'B&W Toner Level', value: `${analytics.stock.bwTonerPercent}%`, pct: analytics.stock.bwTonerPercent, low: analytics.stock.bwTonerPercent <= analytics.stock.lowInkThreshold },
                  { label: 'Color Ink Tank', value: `${analytics.stock.colorInkPercent}%`, pct: analytics.stock.colorInkPercent, low: analytics.stock.colorInkPercent <= analytics.stock.lowInkThreshold },
                ].map((bar) => (
                  <div key={bar.label}>
                    <div className="mb-1 flex justify-between text-xs font-semibold">
                      <span className="text-slate-700">{bar.label}</span>
                      <span className={bar.low ? 'text-rose-600' : 'text-slate-900'}>
                        {bar.value} {bar.low ? '(LOW!)' : ''}
                      </span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all ${
                          bar.low ? 'bg-rose-500' : 'bg-emerald-500'
                        }`}
                        style={{ width: `${Math.max(3, bar.pct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: COUNTER QR STANDEE */}
      {tab === 'qr' && shop && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="printable-area mx-auto w-full max-w-md rounded-3xl border-2 border-slate-900 bg-white p-8 text-center shadow-lg">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3 py-1 text-xs font-bold text-white">
              <Printer className="h-3.5 w-3.5" />
              SCAN SE PRINT • ZERO APP
            </div>
            <h2 className="mt-4 text-2xl font-black text-slate-900">{shop.name}</h2>
            <p className="mt-1 text-xs text-slate-600">{shop.tagline}</p>

            {shopQrUrl && (
              <div className="mx-auto my-6 w-fit rounded-2xl border-4 border-brand-600 bg-white p-3">
                <img src={shopQrUrl} alt="Shop QR" className="h-56 w-56" />
              </div>
            )}

            <p className="text-sm font-extrabold text-slate-900">
              Scan with Phone Camera → Upload PDF / Photo → Print!
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
              <div>
                <p className="font-bold text-slate-500">B&W A4</p>
                <p className="text-base font-black text-slate-900">₹{shop.pricing.bwSingleA4}</p>
              </div>
              <div>
                <p className="font-bold text-slate-500">Color A4</p>
                <p className="text-base font-black text-brand-700">₹{shop.pricing.colorSingleA4}</p>
              </div>
            </div>
            <p className="mt-3 text-[11px] font-semibold text-emerald-700">
              🔒 AES-256 Encrypted · Auto-deleted after pickup
            </p>
            <p className="mt-1 font-mono text-[10px] text-slate-400">{publicShopUrl}</p>
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
            <h3 className="text-lg font-bold text-slate-900">Counter QR Standee Controls</h3>
            <p className="text-sm text-slate-600">
              Print this standee on A4 glossy or normal paper, laminate it, and keep it on your shop counter. Customers scan it directly with Google Lens, iPhone Camera, or Paytm/PhonePe scanner.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-700"
              >
                <Printer className="h-4 w-4" />
                Print A4 Standee
              </button>
              {shopQrUrl && (
                <a
                  href={shopQrUrl}
                  download={`${shop.slug}-qr.png`}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-50"
                >
                  <Download className="h-4 w-4" />
                  Download QR PNG
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: WINDOWS PRINT AGENT */}
      {tab === 'agent' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <MonitorSmartphone className="h-5 w-5 text-brand-600" />
              Pair Windows Auto-Print Agent
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Run the included Electron + SumatraPDF agent (<code>/agent</code>) on your Windows 10/11 shop PC. It stays in the system tray, receives paid orders in real time, routes B&W vs Color vs A3 jobs automatically, and deletes temp files right after printing.
            </p>

            <div className="mt-4 flex flex-wrap gap-2.5">
              <a
                href="/api/agent/download"
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-slate-800"
              >
                <Download className="h-4 w-4 text-emerald-400" />
                Download Windows Agent (.exe)
              </a>
              <button
                onClick={generatePairing}
                className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-orange-700"
              >
                <KeyRound className="h-4 w-4" />
                Generate 6-Digit Pairing Code
              </button>
            </div>

            {pairingCode && (
              <div className="mt-4 rounded-2xl border-2 border-dashed border-brand-300 bg-brand-50 p-5 text-center">
                <p className="text-xs font-bold uppercase tracking-wider text-brand-700">
                  Enter this code in your Windows Print Agent
                </p>
                <p className="mt-1 font-mono text-4xl font-black tracking-[0.25em] text-brand-900">
                  {pairingCode.code}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Expires at {new Date(pairingCode.expiresAt).toLocaleTimeString('en-IN')}
                </p>
              </div>
            )}

            <div className="mt-5 rounded-xl bg-slate-900 p-4 font-mono text-xs text-emerald-300">
              <p className="text-slate-400"># Start agent on Windows PC:</p>
              <p>cd scanseprint-pro/agent</p>
              <p>npm install</p>
              <p>npm start</p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h3 className="mb-4 text-lg font-bold text-slate-900">Connected Shop PCs</h3>
            {agents.length === 0 ? (
              <div className="rounded-xl bg-slate-50 p-8 text-center text-sm text-slate-500">
                No Windows Print Agent paired yet. Generate a 6-digit code to link your PC.
              </div>
            ) : (
              <div className="space-y-3">
                {agents.map((ag) => (
                  <div
                    key={ag.id}
                    className="rounded-xl border border-slate-200 p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">{ag.deviceName}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          ag.online
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {ag.online ? (ag.paused ? 'Online (Paused)' : 'Online') : 'Offline'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      B&W → {ag.printerMap?.bw || 'Default'} · Color →{' '}
                      {ag.printerMap?.color || 'Default'}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Last seen: {new Date(ag.lastSeenAt).toLocaleString('en-IN')} · v{ag.appVersion}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: SETTINGS */}
      {tab === 'settings' && settingsDraft && (
        <form onSubmit={saveSettings} className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
            <h3 className="text-base font-bold text-slate-900">Shop Profile & Security</h3>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Shop Name</label>
              <input
                value={settingsDraft.name}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, name: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Direct UPI ID (0% commission)
              </label>
              <input
                value={settingsDraft.upiId}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, upiId: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm outline-none focus:border-brand-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Address</label>
              <input
                value={settingsDraft.address}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, address: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-500"
              />
            </div>
            <div className="space-y-2 pt-2">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={settingsDraft.autoPrintPaid}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, autoPrintPaid: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-brand-600"
                />
                Auto-print orders on Windows Agent only after marking Paid
              </label>
              <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={settingsDraft.requirePickupPin}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, requirePickupPin: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-brand-600"
                />
                Require 4-digit Pickup PIN before marking Collected
              </label>
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
            <h3 className="text-base font-bold text-slate-900">Print Pricing (INR ₹)</h3>
            <div className="grid grid-cols-2 gap-3">
              {[
                { key: 'bwSingleA4', label: 'B&W Single (A4)' },
                { key: 'bwDuplexA4', label: 'B&W Duplex (A4 sheet)' },
                { key: 'colorSingleA4', label: 'Color Single (A4)' },
                { key: 'colorDuplexA4', label: 'Color Duplex (A4 sheet)' },
                { key: 'a3Multiplier', label: 'A3 Multiplier (e.g. 2x)' },
                { key: 'legalMultiplier', label: 'Legal Multiplier (1.25x)' },
              ].map((field) => (
                <div key={field.key}>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    {field.label}
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    value={settingsDraft.pricing[field.key as keyof Shop['pricing']] as number}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        pricing: {
                          ...settingsDraft.pricing,
                          [field.key]: parseFloat(e.target.value) || 0,
                        },
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold outline-none focus:border-brand-500"
                  />
                </div>
              ))}
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="mt-4 w-full rounded-xl bg-brand-600 py-2.5 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {savingSettings ? 'Saving…' : 'Save Settings'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 6: PRIVACY & AUDIT LOG */}
      {tab === 'privacy' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
            <div>
              <h3 className="flex items-center gap-2 font-bold text-emerald-900">
                <ShieldCheck className="h-5 w-5 text-emerald-600" />
                Zero-Trust File Vault (AES-256-GCM)
              </h3>
              <p className="mt-0.5 text-xs text-emerald-800">
                Auto-wipe rules: Collected = Instant · Printed/Cancelled = 2 hours · Unclosed = 24 hours.
              </p>
            </div>
            <button
              onClick={handleRunGlobalCleanup}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Purge Expired Files Now
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h4 className="mb-3 text-sm font-bold text-slate-900">Security Audit Trail</h4>
            <div className="divide-y divide-slate-100">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div>
                    <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold text-slate-800">
                      {log.orderNo}
                    </span>
                    <span className="font-semibold text-slate-700">{log.detail}</span>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {new Date(log.timestamp).toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PIN VERIFY MODAL */}
      {pinModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={confirmCollectWithPin}
            className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Verify Pickup PIN</h3>
              <button
                type="button"
                onClick={() => setPinModalOrder(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Ask <strong>{pinModalOrder.customerName}</strong> for the 4-digit PIN on order{' '}
              <strong>{pinModalOrder.orderNo}</strong>. (Demo hint: {pinModalOrder.pickupPin})
            </p>
            <input
              autoFocus
              maxLength={4}
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value.replace(/\D/g, ''));
                setPinError('');
              }}
              placeholder="0000"
              className="mt-4 w-full rounded-xl border-2 border-slate-200 px-4 py-3 text-center font-mono text-2xl font-black tracking-[0.4em] outline-none focus:border-brand-600"
            />
            {pinError && (
              <p className="mt-2 text-center text-xs font-semibold text-rose-600">{pinError}</p>
            )}
            <button
              type="submit"
              className="mt-4 w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
            >
              Verify & Mark Collected (Wipe Files)
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
