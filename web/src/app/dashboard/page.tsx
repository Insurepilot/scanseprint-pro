'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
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
  Store,
  Zap,
} from 'lucide-react';
import { Order, OrderStatus, Shop } from '@/lib/types';
import { formatBytes, formatINR } from '@/lib/pricing';
import { OrderStatusBadge, PaymentStatusBadge } from '@/components/StatusBadge';
import { playNewOrderChime, playPrinterStartSound, playPrintDoneSound } from '@/components/SoundAlert';
import { useLang } from '@/components/LangContext';
import { useAuth } from '@/components/AuthContext';
import LivePrinter3D from '@/components/LivePrinter3D';
import {
  getSupabaseBrowser,
  rowToOrder,
  slugifyShopName,
  VAULT_BUCKET,
} from '@/lib/supabase-browser';

type Tab = 'orders' | 'analytics' | 'qr' | 'agent' | 'settings' | 'privacy';

interface RealAuditLog {
  id: string;
  order_no: string;
  action: string;
  detail: string;
  created_at: string;
}

interface RealAgent {
  id: string;
  device_name: string;
  printers: string[];
  printer_map: { bw: string; color: string; a3: string; legal: string };
  paused: boolean;
  app_version: string;
  last_seen_at: string;
}

export default function DashboardPage() {
  const router = useRouter();
  const { t } = useLang();
  const { user, shop, loading: authLoading, refreshShop } = useAuth();
  const supabase = getSupabaseBrowser();

  const [tab, setTab] = useState<Tab>('orders');
  const [orders, setOrders] = useState<Order[]>([]);
  const [auditLogs, setAuditLogs] = useState<RealAuditLog[]>([]);
  const [agents, setAgents] = useState<RealAgent[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [soundOn, setSoundOn] = useState(true);
  const [realtimeOn, setRealtimeOn] = useState(false);
  const [toast, setToast] = useState('');

  // Onboarding form (if signed in user has no shop row yet)
  const [newShopName, setNewShopName] = useState('');
  const [newShopSlug, setNewShopSlug] = useState('');
  const [newShopUpi, setNewShopUpi] = useState('');
  const [newShopPhone, setNewShopPhone] = useState('');
  const [newShopAddress, setNewShopAddress] = useState('');
  const [creatingShop, setCreatingShop] = useState(false);
  const [onboardErr, setOnboardErr] = useState('');

  // Pairing code
  const [pairingCode, setPairingCode] = useState<{ code: string; expiresAt: string } | null>(null);

  // PIN verification modal
  const [pinModalOrder, setPinModalOrder] = useState<Order | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  // QR standee image
  const [shopQrUrl, setShopQrUrl] = useState('');
  const [appOrigin, setAppOrigin] = useState('https://scanseprint-pro.vercel.app');

  // Settings form copy
  const [settingsDraft, setSettingsDraft] = useState<Shop | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  }, []);

  // Redirect unauthenticated users to real /login
  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/login');
    }
  }, [authLoading, user, router]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setAppOrigin(window.location.origin);
    }
  }, []);

  useEffect(() => {
    if (shop) {
      setSettingsDraft(shop);
    }
  }, [shop]);

  const fetchShopData = useCallback(async () => {
    if (!supabase || !shop) return;
    setLoadingData(true);
    try {
      const [ordRes, logRes, agRes] = await Promise.all([
        supabase
          .from('orders')
          .select('*, order_files(*)')
          .eq('shop_id', shop.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('privacy_audit_logs')
          .select('*')
          .eq('shop_id', shop.id)
          .order('created_at', { ascending: false })
          .limit(40),
        supabase
          .from('agents')
          .select('*')
          .eq('shop_id', shop.id)
          .order('last_seen_at', { ascending: false }),
      ]);

      if (ordRes.data) setOrders(ordRes.data.map(rowToOrder));
      if (logRes.data) setAuditLogs(logRes.data as RealAuditLog[]);
      if (agRes.data) setAgents(agRes.data as RealAgent[]);
    } finally {
      setLoadingData(false);
    }
  }, [supabase, shop]);

  useEffect(() => {
    fetchShopData();
  }, [fetchShopData]);

  // Real Supabase Realtime subscription for live orders
  useEffect(() => {
    if (!supabase || !shop) return;

    const channel = supabase
      .channel(`shop-orders-${shop.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `shop_id=eq.${shop.id}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            if (soundOn) playNewOrderChime();
            const rec = payload.new as { order_no?: string };
            showToast(`New live order ${rec.order_no || ''} received!`);
          } else if (payload.eventType === 'UPDATE' && soundOn) {
            const rec = payload.new as { status?: string; order_no?: string };
            if (rec.status === 'printing') {
              playPrinterStartSound();
            } else if (rec.status === 'printed') {
              playPrintDoneSound();
              showToast(`Order ${rec.order_no || ''} printed & ready!`);
            }
          }
          fetchShopData();
        }
      )
      .subscribe((status) => {
        setRealtimeOn(status === 'SUBSCRIBED');
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, shop, soundOn, showToast, fetchShopData]);

  // Generate QR for REAL shop slug
  const publicShopUrl = useMemo(() => {
    if (!shop) return '';
    return `${appOrigin}/s/${shop.slug}`;
  }, [appOrigin, shop]);

  useEffect(() => {
    if (!publicShopUrl) return;
    QRCode.toDataURL(publicShopUrl, { width: 320, margin: 1 })
      .then(setShopQrUrl)
      .catch(() => setShopQrUrl(''));
  }, [publicShopUrl]);

  // Filtered orders
  const visibleOrders = useMemo(() => {
    return orders.filter((o) => {
      if (statusFilter === 'pending_payment') {
        if (o.paymentStatus === 'paid' || o.status === 'cancelled') return false;
      } else if (statusFilter !== 'all' && o.status !== statusFilter) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          o.orderNo.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerPhone.includes(q) ||
          o.pickupPin.includes(q) ||
          o.files.some((f) => f.originalName.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [orders, statusFilter, search]);

  // Real computed analytics
  const analytics = useMemo(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    let todayRevenue = 0;
    let todayOrders = 0;
    let totalRevenue = 0;
    let totalPages = 0;
    let totalBwSheets = 0;
    let totalColorSheets = 0;
    let upiRevenue = 0;
    let cashRevenue = 0;
    let queuedCount = 0;
    let pendingPayCount = 0;
    let activeFiles = 0;
    let purgedFiles = 0;

    const dailyMap = new Map<string, { date: string; revenue: number; orders: number }>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const key = d.toISOString().slice(0, 10);
      dailyMap.set(key, {
        date: d.toLocaleDateString('en-IN', { weekday: 'short' }),
        revenue: 0,
        orders: 0,
      });
    }

    for (const o of orders) {
      if (o.status !== 'cancelled') {
        totalRevenue += o.totalAmount;
        totalPages += o.totalPages;
        totalBwSheets += o.bwSheets;
        totalColorSheets += o.colorSheets;
        if (o.paymentMethod === 'upi') upiRevenue += o.totalAmount;
        else cashRevenue += o.totalAmount;

        const key = o.createdAt.slice(0, 10);
        if (key === todayKey) {
          todayRevenue += o.totalAmount;
          todayOrders++;
        }
        const b = dailyMap.get(key);
        if (b) {
          b.revenue += o.totalAmount;
          b.orders++;
        }
      }
      if (o.status === 'queued') queuedCount++;
      if (o.paymentStatus !== 'paid' && o.status !== 'cancelled') pendingPayCount++;
      for (const f of o.files) {
        if (f.hasBlob && !f.deletedAt) activeFiles++;
        else if (f.deletedAt) purgedFiles++;
      }
    }

    const stock = shop?.stock || {
      a4Sheets: 500,
      a3Sheets: 100,
      legalSheets: 150,
      lowPaperThreshold: 100,
      bwTonerPercent: 100,
      colorInkPercent: 100,
      lowInkThreshold: 20,
    };

    return {
      todayRevenue,
      todayOrders,
      totalRevenue,
      totalOrders: orders.length,
      totalPages,
      totalBwSheets,
      totalColorSheets,
      upiRevenue,
      cashRevenue,
      queuedCount,
      pendingPayCount,
      activeFiles,
      purgedFiles,
      dailySeries: Array.from(dailyMap.values()),
      stock,
      lowPaperAlert: stock.a4Sheets <= stock.lowPaperThreshold || stock.a3Sheets <= 25,
      lowInkAlert:
        stock.bwTonerPercent <= stock.lowInkThreshold ||
        stock.colorInkPercent <= stock.lowInkThreshold,
    };
  }, [orders, shop]);

  const maxDailyRev = useMemo(() => {
    return Math.max(10, ...analytics.dailySeries.map((d) => d.revenue));
  }, [analytics]);

  async function handleCreateShop(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !user) return;
    setOnboardErr('');
    const baseSlug = slugifyShopName(newShopSlug || newShopName);
    if (!newShopName.trim() || !baseSlug) {
      setOnboardErr('Please enter a valid Shop Name and URL slug.');
      return;
    }
    setCreatingShop(true);
    try {
      // 1. Check if this owner already has a shop (prevents duplicate slug error!)
      const { data: existingMine } = await supabase
        .from('shops')
        .select('id')
        .eq('owner_id', user.id)
        .limit(1)
        .maybeSingle();

      if (existingMine) {
        await refreshShop();
        showToast('Loaded your existing shop!');
        return;
      }

      // 2. Try creating with requested slug
      let { error } = await supabase.from('shops').insert({
        owner_id: user.id,
        slug: baseSlug,
        name: newShopName.trim(),
        owner_name: user.user_metadata?.full_name || '',
        phone: newShopPhone.trim(),
        upi_id: newShopUpi.trim(),
        address: newShopAddress.trim(),
        tagline: 'Fast QR Print • B&W • Color • Instant Pickup',
        is_open: true,
      });

      // 3. If slug is already taken by someone else, automatically add a short unique suffix
      if (error?.code === '23505') {
        const uniqueSlug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;
        const retry = await supabase.from('shops').insert({
          owner_id: user.id,
          slug: uniqueSlug,
          name: newShopName.trim(),
          owner_name: user.user_metadata?.full_name || '',
          phone: newShopPhone.trim(),
          upi_id: newShopUpi.trim(),
          address: newShopAddress.trim(),
          tagline: 'Fast QR Print • B&W • Color • Instant Pickup',
          is_open: true,
        });
        error = retry.error;
        if (!error) {
          showToast(`That URL was taken — created /s/${uniqueSlug} instead!`);
        }
      }

      if (error) throw error;
      await refreshShop();
      showToast('Your live print shop & QR standee are ready!');
    } catch (err) {
      setOnboardErr(err instanceof Error ? err.message : 'Could not create shop');
    } finally {
      setCreatingShop(false);
    }
  }

  async function updateOrderRow(
    order: Order,
    patch: { status?: OrderStatus; paymentStatus?: string }
  ) {
    if (!supabase || !shop) return;
    const now = new Date().toISOString();
    const dbPatch: Record<string, unknown> = { updated_at: now };

    if (patch.paymentStatus) dbPatch.payment_status = patch.paymentStatus;
    if (patch.status) {
      dbPatch.status = patch.status;
      if (patch.status === 'printed' && !order.printedAt) dbPatch.printed_at = now;
      if (patch.status === 'cancelled' && !order.cancelledAt) dbPatch.cancelled_at = now;
      if (patch.status === 'collected') dbPatch.collected_at = now;
    }

    const { error } = await supabase
      .from('orders')
      .update(dbPatch)
      .eq('id', order.id)
      .eq('shop_id', shop.id);

    if (error) {
      showToast(error.message);
      return;
    }

    // Deduct stock once on print/collect
    if (
      patch.status &&
      (patch.status === 'printed' || patch.status === 'collected') &&
      !order.stockDeducted
    ) {
      const nextStock = { ...shop.stock };
      for (const f of order.files) {
        if (f.paperSize === 'A3') nextStock.a3Sheets = Math.max(0, nextStock.a3Sheets - f.physicalSheets);
        else if (f.paperSize === 'Legal') nextStock.legalSheets = Math.max(0, nextStock.legalSheets - f.physicalSheets);
        else nextStock.a4Sheets = Math.max(0, nextStock.a4Sheets - f.physicalSheets);
      }
      nextStock.bwTonerPercent = Math.max(
        0,
        Number((nextStock.bwTonerPercent - order.bwSheets * 0.08).toFixed(1))
      );
      nextStock.colorInkPercent = Math.max(
        0,
        Number((nextStock.colorInkPercent - order.colorSheets * 0.25).toFixed(1))
      );
      await supabase.from('shops').update({ stock: nextStock }).eq('id', shop.id);
      await supabase.from('orders').update({ stock_deducted: true }).eq('id', order.id);
      await refreshShop();
    }

    if (patch.status === 'printing' && soundOn) {
      playPrinterStartSound();
    } else if (patch.status === 'printed' && soundOn) {
      playPrintDoneSound();
    }

    if (patch.status === 'collected') {
      await wipeOrderFiles(order, 'collected_instant_purge');
    }

    fetchShopData();
  }

  async function wipeOrderFiles(order: Order, reason = 'manual_shop_purge') {
    if (!supabase || !shop) return;
    const now = new Date().toISOString();
    const paths = order.files
      .filter((f) => f.storagePath && !f.deletedAt)
      .map((f) => f.storagePath);

    if (paths.length > 0) {
      await supabase.storage.from(VAULT_BUCKET).remove(paths);
      await supabase
        .from('order_files')
        .update({ deleted_at: now })
        .eq('order_id', order.id);
    }

    await supabase
      .from('orders')
      .update({ files_purged_at: now, purge_reason: reason })
      .eq('id', order.id);

    await supabase.from('privacy_audit_logs').insert({
      shop_id: shop.id,
      order_no: order.orderNo,
      action: reason === 'collected_instant_purge' ? 'auto_purge' : 'manual_purge',
      detail: `Wiped ${paths.length} private file(s) from vault (${reason}).`,
    });

    showToast(`Wiped ${paths.length} file(s) for ${order.orderNo}.`);
    fetchShopData();
  }

  async function openPrivateFile(storagePath: string, downloadName?: string) {
    if (!supabase) return;
    const { data, error } = await supabase.storage
      .from(VAULT_BUCKET)
      .createSignedUrl(storagePath, 60, downloadName ? { download: downloadName } : undefined);
    if (error || !data?.signedUrl) {
      showToast('File has been purged or is unavailable.');
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }

  function handleCollectClick(order: Order) {
    if (shop?.requirePickupPin) {
      setPinModalOrder(order);
      setPinInput('');
      setPinError('');
    } else {
      updateOrderRow(order, { status: 'collected' });
    }
  }

  async function confirmCollectWithPin(e: React.FormEvent) {
    e.preventDefault();
    if (!pinModalOrder || !supabase || !shop) return;
    if (pinInput.trim() !== pinModalOrder.pickupPin) {
      setPinError('Incorrect 4-digit Pickup PIN. Ask customer for the PIN shown on their tracker.');
      return;
    }
    await supabase.from('privacy_audit_logs').insert({
      shop_id: shop.id,
      order_no: pinModalOrder.orderNo,
      action: 'pin_verified',
      detail: `Pickup PIN verified for ${pinModalOrder.customerName}.`,
    });
    const ord = pinModalOrder;
    setPinModalOrder(null);
    await updateOrderRow(ord, { status: 'collected' });
  }

  async function generatePairing() {
    if (!supabase || !shop) return;
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const { error } = await supabase.from('pairing_codes').insert({
      code,
      shop_id: shop.id,
      expires_at: expiresAt,
      used: false,
    });
    if (error) {
      showToast(error.message);
      return;
    }
    setPairingCode({ code, expiresAt });
    showToast('6-digit agent pairing code generated (valid 10 min).');
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !shop || !settingsDraft) return;
    setSavingSettings(true);
    const { error } = await supabase
      .from('shops')
      .update({
        name: settingsDraft.name,
        tagline: settingsDraft.tagline,
        phone: settingsDraft.phone,
        address: settingsDraft.address,
        upi_id: settingsDraft.upiId,
        open_hours: settingsDraft.openHours,
        auto_print_paid: settingsDraft.autoPrintPaid,
        express_mode: Boolean(settingsDraft.expressMode),
        require_pickup_pin: settingsDraft.requirePickupPin,
        pricing: settingsDraft.pricing,
        stock: settingsDraft.stock,
        updated_at: new Date().toISOString(),
      })
      .eq('id', shop.id);
    setSavingSettings(false);
    if (error) {
      showToast(error.message);
      return;
    }
    await refreshShop();
    showToast('Settings saved to Supabase!');
  }

  async function toggleShopOpen() {
    if (!supabase || !shop) return;
    const next = !shop.isOpen;
    const { error } = await supabase
      .from('shops')
      .update({ is_open: next, updated_at: new Date().toISOString() })
      .eq('id', shop.id);
    if (!error) {
      await refreshShop();
      showToast(next ? 'Shop is now OPEN for orders' : 'Shop is now CLOSED');
    }
  }

  async function toggleExpressMode() {
    if (!supabase || !shop) return;
    const next = !Boolean(shop.expressMode);
    const { error } = await supabase
      .from('shops')
      .update({ express_mode: next, updated_at: new Date().toISOString() })
      .eq('id', shop.id);
    if (error) {
      showToast(error.message);
      return;
    }
    await refreshShop();
    showToast(
      next
        ? 'Express Mode ON — Orders auto-print as soon as customer confirms preview!'
        : 'Express Mode OFF — Manual Start Printing mode active.'
    );
  }

  async function purgeAllExpired() {
    const nowMs = Date.now();
    let count = 0;
    for (const o of orders) {
      const hasActive = o.files.some((f) => f.hasBlob && !f.deletedAt);
      if (!hasActive) continue;
      const oldPrinted =
        (o.status === 'printed' || o.status === 'cancelled') &&
        nowMs - new Date(o.updatedAt).getTime() >= 2 * 60 * 60 * 1000;
      const oldUpload = nowMs - new Date(o.createdAt).getTime() >= 24 * 60 * 60 * 1000;
      if (o.status === 'collected' || oldPrinted || oldUpload) {
        await wipeOrderFiles(o, 'auto_ttl_cleanup');
        count++;
      }
    }
    if (count === 0) showToast('No expired files found — vault is already clean!');
  }

  if (authLoading || !user) {
    return (
      <div className="mx-auto flex max-w-2xl items-center justify-center px-4 py-24 text-sm text-slate-500">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin text-orange-600" />
        Checking authentication…
      </div>
    );
  }

  // First-time onboarding if user has no shop yet
  if (!shop) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <form
          onSubmit={handleCreateShop}
          className="rounded-3xl border border-orange-200 bg-white p-7 shadow-xl"
        >
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-orange-500 text-white">
            <Store className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-2xl font-black text-slate-900">Setup Your Live Print Shop</h1>
          <p className="mt-1 text-xs text-slate-500">
            Signed in as <strong>{user.email}</strong>. Create your shop to get your personal QR link.
          </p>

          {onboardErr && (
            <div className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {onboardErr}
            </div>
          )}

          <div className="mt-5 space-y-3">
            <input
              required
              value={newShopName}
              onChange={(e) => {
                setNewShopName(e.target.value);
                setNewShopSlug(slugifyShopName(e.target.value));
              }}
              placeholder="Shop Name (e.g. Verma Digital Prints) *"
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-orange-500"
            />
            <input
              required
              value={newShopSlug}
              onChange={(e) => setNewShopSlug(slugifyShopName(e.target.value))}
              placeholder="URL Slug (e.g. verma-digital-prints) *"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono text-xs outline-none focus:border-orange-500"
            />
            <input
              value={newShopPhone}
              onChange={(e) => setNewShopPhone(e.target.value)}
              placeholder="Phone / WhatsApp"
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-orange-500"
            />
            <input
              value={newShopUpi}
              onChange={(e) => setNewShopUpi(e.target.value)}
              placeholder="UPI ID (e.g. yourshop@ybl)"
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-mono text-sm outline-none focus:border-orange-500"
            />
            <input
              value={newShopAddress}
              onChange={(e) => setNewShopAddress(e.target.value)}
              placeholder="Shop Address"
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-orange-500"
            />
          </div>

          <button
            type="submit"
            disabled={creatingShop}
            className="btn-shimmer mt-5 w-full rounded-xl py-3 text-sm font-extrabold text-white"
          >
            {creatingShop ? 'Creating Shop…' : 'Launch My Shop QR →'}
          </button>
        </form>
      </div>
    );
  }

  const tabs: Array<{ key: Tab; label: string; icon: React.ElementType }> = [
    { key: 'orders', label: t('Orders Queue', 'ऑर्डर कतार'), icon: Printer },
    { key: 'analytics', label: t('Analytics & Stock', 'एनालिटिक्स'), icon: BarChart3 },
    { key: 'qr', label: t('My QR Standee', 'मेरा QR पोस्टर'), icon: QrCode },
    { key: 'agent', label: t('Print Agent', 'प्रिंट एजेंट'), icon: MonitorSmartphone },
    { key: 'settings', label: t('Settings', 'सेटिंग्स'), icon: Settings },
    { key: 'privacy', label: t('Privacy & Vault', 'प्राइवेसी लॉग'), icon: ShieldCheck },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-xs font-semibold text-white shadow-xl">
          <Sparkles className="h-4 w-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {/* Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-black text-slate-900">{shop.name}</h1>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                realtimeOn ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${realtimeOn ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              {realtimeOn ? 'Supabase Live ON' : 'Connecting…'}
            </span>
            {shop.expressMode && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-black text-amber-800">
                <Zap className="h-3 w-3 fill-amber-500 text-amber-600" />
                EXPRESS AUTO-PRINT ON
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Today: <strong className="text-slate-900">{formatINR(analytics.todayRevenue)}</strong> ·{' '}
            {analytics.todayOrders} orders · {analytics.queuedCount} in queue ·{' '}
            <Link href={`/s/${shop.slug}`} className="font-mono font-semibold text-blue-700 hover:underline">
              /s/{shop.slug}
            </Link>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={toggleExpressMode}
            title="When ON, customer orders auto-print as soon as they confirm preview — no need to tap Start Printing!"
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
              shop.expressMode
                ? 'border-amber-400 bg-amber-500 text-white shadow-sm hover:bg-amber-600'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Zap className={`h-3.5 w-3.5 ${shop.expressMode ? 'fill-white' : 'text-amber-500'}`} />
            {shop.expressMode ? 'Express ON' : 'Express OFF'}
          </button>

          <button
            onClick={() => setSoundOn((s) => !s)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
              soundOn ? 'border-orange-200 bg-orange-50 text-orange-700' : 'border-slate-200 text-slate-500'
            }`}
          >
            {soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            {soundOn ? 'Chime ON' : 'Muted'}
          </button>

          <button
            onClick={toggleShopOpen}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold text-white ${
              shop.isOpen ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
            }`}
          >
            <Power className="h-3.5 w-3.5" />
            {shop.isOpen ? 'Shop OPEN' : 'Shop CLOSED'}
          </button>

          <button
            onClick={fetchShopData}
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
            title="Refresh"
          >
            <RefreshCw className={`h-4 w-4 ${loadingData ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {(analytics.lowPaperAlert || analytics.lowInkAlert) && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-800">
          <AlertTriangle className="h-4 w-4 text-amber-600" />
          Low stock alert: {analytics.lowPaperAlert ? 'Refill A4/A3 paper trays. ' : ''}
          {analytics.lowInkAlert ? 'Toner/Ink running low.' : ''}
        </div>
      )}

      {/* Tabs */}
      <div className="mb-5 flex gap-1.5 overflow-x-auto pb-1">
        {tabs.map((tb) => {
          const Icon = tb.icon;
          const active = tab === tb.key;
          return (
            <button
              key={tb.key}
              onClick={() => setTab(tb.key)}
              className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                active ? 'bg-slate-900 text-white shadow-sm' : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tb.label}
              {tb.key === 'orders' && analytics.queuedCount > 0 && (
                <span className="ml-1 rounded-full bg-orange-400 px-1.5 py-0.5 text-[10px] font-black text-slate-900">
                  {analytics.queuedCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB: ORDERS */}
      {tab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Order #, Customer, Phone, File, PIN…"
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs outline-none focus:border-orange-500"
              />
            </div>
            {['all', 'pending_payment', 'queued', 'printing', 'printed', 'collected'].map((f) => (
              <button
                key={f}
                onClick={() => setStatusFilter(f)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${
                  statusFilter === f ? 'bg-orange-600 text-white' : 'border border-slate-200 bg-white text-slate-600'
                }`}
              >
                {f.replace('_', ' ')}
              </button>
            ))}
          </div>

          {visibleOrders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
              <QrCode className="mx-auto h-10 w-10 text-orange-500" />
              <h3 className="mt-3 text-base font-bold text-slate-900">No print orders yet</h3>
              <p className="mt-1 text-xs text-slate-500">
                Print your real shop QR standee or share your link to receive your first customer order!
              </p>
              <div className="mt-4 flex justify-center gap-2">
                <button
                  onClick={() => setTab('qr')}
                  className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700"
                >
                  Open My QR Standee
                </button>
                <Link
                  href={`/s/${shop.slug}`}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Open Customer Page →
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid gap-3">
              {visibleOrders.map((order) => (
                <div key={order.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-black text-slate-900">{order.orderNo}</span>
                        <OrderStatusBadge status={order.status} />
                        <PaymentStatusBadge status={order.paymentStatus} />
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                          <KeyRound className="h-3 w-3 text-orange-600" />
                          PIN required
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-slate-800">
                        {order.customerName}
                        {order.customerPhone ? ` · ${order.customerPhone}` : ''}
                      </p>
                      <p className="text-xs text-slate-500">
                        {new Date(order.createdAt).toLocaleString('en-IN')} · {order.paymentMethod.toUpperCase()}
                        {order.utrNumber ? ` · UTR: ${order.utrNumber}` : ''} · {order.totalPages}p / {order.totalSheets}s
                      </p>
                      {order.notes && (
                        <p className="mt-1 rounded-lg bg-amber-50 px-2.5 py-1 text-xs text-amber-800">
                          Note: {order.notes}
                        </p>
                      )}
                    </div>
                    <p className="text-xl font-black text-slate-900">{formatINR(order.totalAmount)}</p>
                  </div>

                  {(order.status === 'printing' || order.status === 'printed') && (
                    <div className="mt-3">
                      <LivePrinter3D
                        orderNo={order.orderNo}
                        label={
                          order.status === 'printing'
                            ? `Sending ${order.files.length} file(s) to connected Windows Agent…`
                            : `Printed & ready! Ask ${order.customerName} for 4-digit Pickup PIN.`
                        }
                        status={order.status === 'printing' ? 'printing' : 'printed'}
                        compact
                      />
                    </div>
                  )}

                  <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3">
                    {order.files.map((f) => (
                      <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs">
                        <div className="flex min-w-0 items-center gap-2">
                          <FileText className="h-4 w-4 shrink-0 text-slate-500" />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-800">{f.originalName}</p>
                            <p className="text-[11px] text-slate-500">
                              {f.colorMode === 'color' ? 'Color' : 'B&W'} · {f.paperSize} · {f.duplex ? 'Duplex' : 'Single'} · {f.copies}x · Pages: {f.pageRange} · {formatBytes(f.sizeBytes)}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {f.hasBlob && !f.deletedAt ? (
                            <>
                              <span className="inline-flex items-center gap-1 rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                                <Lock className="h-2.5 w-2.5" /> Private Vault
                              </span>
                              <button
                                onClick={() => openPrivateFile(f.storagePath)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                <ExternalLink className="h-3 w-3" /> Preview
                              </button>
                              <button
                                onClick={() => openPrivateFile(f.storagePath, f.originalName)}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                              >
                                <Download className="h-3 w-3" /> Download
                              </button>
                            </>
                          ) : (
                            <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                              Purged for privacy
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                    {order.paymentStatus !== 'paid' && order.status !== 'cancelled' && (
                      <button
                        onClick={() => updateOrderRow(order, { paymentStatus: 'paid' })}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <IndianRupee className="h-3.5 w-3.5" /> Confirm Paid
                      </button>
                    )}
                    {order.status === 'queued' && (
                      <button
                        onClick={() => updateOrderRow(order, { status: 'printing' })}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
                      >
                        <Printer className="h-3.5 w-3.5" /> Start Printing
                      </button>
                    )}
                    {(order.status === 'queued' || order.status === 'printing') && (
                      <button
                        onClick={() => updateOrderRow(order, { status: 'printed' })}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Mark Ready
                      </button>
                    )}
                    {order.status !== 'collected' && order.status !== 'cancelled' && (
                      <button
                        onClick={() => handleCollectClick(order)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                      >
                        <KeyRound className="h-3.5 w-3.5" /> Collected & Wipe
                      </button>
                    )}
                    {order.files.some((f) => f.hasBlob && !f.deletedAt) && (
                      <button
                        onClick={() => wipeOrderFiles(order)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Wipe Files
                      </button>
                    )}
                    {order.status !== 'cancelled' && order.status !== 'collected' && (
                      <button
                        onClick={() => updateOrderRow(order, { status: 'cancelled' })}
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

      {/* TAB: ANALYTICS */}
      {tab === 'analytics' && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-semibold text-slate-500">Total Revenue</p>
              <p className="mt-1 text-2xl font-black text-slate-900">{formatINR(analytics.totalRevenue)}</p>
              <p className="mt-1 text-xs text-emerald-600">
                UPI: {formatINR(analytics.upiRevenue)} · Cash: {formatINR(analytics.cashRevenue)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-semibold text-slate-500">Pages Printed</p>
              <p className="mt-1 text-2xl font-black text-slate-900">{analytics.totalPages}</p>
              <p className="mt-1 text-xs text-slate-500">
                B&W: {analytics.totalBwSheets}s · Color: {analytics.totalColorSheets}s
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-semibold text-slate-500">Private Vault Files</p>
              <p className="mt-1 text-2xl font-black text-blue-700">{analytics.activeFiles}</p>
              <p className="mt-1 text-xs text-slate-500">{analytics.purgedFiles} wiped for privacy</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-semibold text-slate-500">Pending Payment</p>
              <p className="mt-1 text-2xl font-black text-amber-600">{analytics.pendingPayCount}</p>
              <p className="mt-1 text-xs text-slate-500">Awaiting UPI/Cash verify</p>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h3 className="text-sm font-bold text-slate-900">Last 7 Days Revenue</h3>
              <div className="mt-6 flex h-44 items-end gap-3">
                {analytics.dailySeries.map((d) => {
                  const pct = Math.max(6, Math.round((d.revenue / maxDailyRev) * 100));
                  return (
                    <div key={d.date} className="flex flex-1 flex-col items-center gap-1.5">
                      <span className="text-[10px] font-bold text-slate-600">{d.revenue > 0 ? `₹${d.revenue}` : ''}</span>
                      <div className="w-full rounded-t-lg bg-gradient-to-t from-orange-500 to-blue-600" style={{ height: `${pct}%` }} />
                      <span className="text-[11px] font-semibold text-slate-500">{d.date}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h3 className="mb-4 text-sm font-bold text-slate-900">Paper & Ink Stock</h3>
              <div className="space-y-4">
                {[
                  { label: 'A4 Sheets', value: `${analytics.stock.a4Sheets} sheets`, pct: Math.min(100, (analytics.stock.a4Sheets / 500) * 100), low: analytics.stock.a4Sheets <= analytics.stock.lowPaperThreshold },
                  { label: 'A3 Sheets', value: `${analytics.stock.a3Sheets} sheets`, pct: Math.min(100, (analytics.stock.a3Sheets / 200) * 100), low: analytics.stock.a3Sheets <= 25 },
                  { label: 'Legal Sheets', value: `${analytics.stock.legalSheets} sheets`, pct: Math.min(100, (analytics.stock.legalSheets / 250) * 100), low: analytics.stock.legalSheets <= 30 },
                  { label: 'B&W Toner', value: `${analytics.stock.bwTonerPercent}%`, pct: analytics.stock.bwTonerPercent, low: analytics.stock.bwTonerPercent <= analytics.stock.lowInkThreshold },
                  { label: 'Color Ink', value: `${analytics.stock.colorInkPercent}%`, pct: analytics.stock.colorInkPercent, low: analytics.stock.colorInkPercent <= analytics.stock.lowInkThreshold },
                ].map((bar) => (
                  <div key={bar.label}>
                    <div className="mb-1 flex justify-between text-xs font-semibold">
                      <span className="text-slate-700">{bar.label}</span>
                      <span className={bar.low ? 'text-rose-600' : 'text-slate-900'}>{bar.value}</span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                      <div className={`h-full rounded-full ${bar.low ? 'bg-rose-500' : 'bg-emerald-500'}`} style={{ width: `${Math.max(3, bar.pct)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: QR STANDEE */}
      {tab === 'qr' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="printable-area mx-auto w-full max-w-md rounded-3xl border-2 border-slate-900 bg-white p-8 text-center shadow-lg">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-orange-600 px-3 py-1 text-xs font-bold text-white">
              <Printer className="h-3.5 w-3.5" /> PRINTPAY • ZERO APP
            </div>
            <h2 className="mt-4 text-2xl font-black text-slate-900">{shop.name}</h2>
            <p className="mt-1 text-xs text-slate-600">{shop.tagline}</p>
            {shopQrUrl && (
              <div className="mx-auto my-6 w-fit rounded-2xl border-4 border-orange-500 bg-white p-3">
                <img src={shopQrUrl} alt="Shop QR" className="h-56 w-56" />
              </div>
            )}
            <p className="text-sm font-extrabold text-slate-900">Scan with Phone → Upload PDF/Photo → Print!</p>
            <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
              <div><p className="font-bold text-slate-500">B&W A4</p><p className="text-base font-black text-slate-900">₹{shop.pricing.bwSingleA4}</p></div>
              <div><p className="font-bold text-slate-500">Color A4</p><p className="text-base font-black text-blue-700">₹{shop.pricing.colorSingleA4}</p></div>
            </div>
            <p className="mt-3 font-mono text-[10px] text-slate-400">{publicShopUrl}</p>
          </div>
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
            <h3 className="text-lg font-bold text-slate-900">Your Personal Shop QR Standee</h3>
            <p className="text-sm text-slate-600">
              Print & laminate this poster for your counter. Any customer scanning it opens <strong>{publicShopUrl}</strong> directly in their browser.
            </p>
            <div className="flex flex-wrap gap-3">
              <button onClick={() => window.print()} className="btn-shimmer inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white">
                <Printer className="h-4 w-4" /> Print A4 Standee
              </button>
              {shopQrUrl && (
                <a href={shopQrUrl} download={`${shop.slug}-qr.png`} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-bold text-slate-800 hover:bg-slate-50">
                  <Download className="h-4 w-4" /> Download PNG
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: WINDOWS AGENT */}
      {tab === 'agent' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <MonitorSmartphone className="h-5 w-5 text-blue-600" /> Windows Auto-Print Agent (.exe)
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Download the compiled 82.7 MB Electron + SumatraPDF Windows installer, pair using a 6-digit code, and route B&W / Color / A3 prints automatically.
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              <a href="/api/agent/download" className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800">
                <Download className="h-4 w-4 text-emerald-400" /> Download Windows Agent (.exe)
              </a>
              <button onClick={generatePairing} className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-orange-700">
                <KeyRound className="h-4 w-4" /> Generate 6-Digit Pairing Code
              </button>
            </div>
            {pairingCode && (
              <div className="mt-4 space-y-3 rounded-2xl border-2 border-dashed border-orange-300 bg-orange-50 p-5">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Step 1 — Paste this Server URL in Windows Agent
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <input
                      readOnly
                      value={appOrigin}
                      className="flex-1 rounded-lg border border-orange-200 bg-white px-3 py-2 font-mono text-xs font-bold text-blue-700"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(appOrigin);
                        showToast('Server URL copied!');
                      }}
                      className="shrink-0 rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700"
                    >
                      Copy URL
                    </button>
                  </div>
                </div>

                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-orange-700">
                    Step 2 — Enter this 6-Digit Pairing Code
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="flex-1 rounded-lg border border-orange-200 bg-white py-2 text-center font-mono text-3xl font-black tracking-[0.25em] text-slate-900">
                      {pairingCode.code}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(pairingCode.code);
                        showToast('6-digit code copied!');
                      }}
                      className="shrink-0 rounded-lg bg-slate-900 px-3 py-3 text-xs font-bold text-white hover:bg-slate-800"
                    >
                      Copy Code
                    </button>
                  </div>
                </div>

                <p className="text-center text-[11px] text-slate-500">
                  Valid until {new Date(pairingCode.expiresAt).toLocaleTimeString('en-IN')} · One-time use
                </p>
              </div>
            )}
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h3 className="mb-4 text-lg font-bold text-slate-900">Connected PCs</h3>
            {agents.length === 0 ? (
              <div className="rounded-xl bg-slate-50 p-8 text-center text-sm text-slate-500">No Windows PC paired yet.</div>
            ) : (
              agents.map((ag) => (
                <div key={ag.id} className="mb-2 rounded-xl border border-slate-200 p-4 text-xs">
                  <p className="font-bold text-slate-900">{ag.device_name}</p>
                  <p className="text-slate-500">Last seen: {new Date(ag.last_seen_at).toLocaleString('en-IN')}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB: SETTINGS */}
      {tab === 'settings' && settingsDraft && (
        <form onSubmit={saveSettings} className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
            <h3 className="text-base font-bold text-slate-900">Shop Profile & Security</h3>
            <input value={settingsDraft.name} onChange={(e) => setSettingsDraft({ ...settingsDraft, name: e.target.value })} placeholder="Shop Name" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            <input value={settingsDraft.upiId} onChange={(e) => setSettingsDraft({ ...settingsDraft, upiId: e.target.value })} placeholder="UPI ID (0% fee)" className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm" />
            <input value={settingsDraft.phone} onChange={(e) => setSettingsDraft({ ...settingsDraft, phone: e.target.value })} placeholder="Phone / WhatsApp" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            <input value={settingsDraft.address} onChange={(e) => setSettingsDraft({ ...settingsDraft, address: e.target.value })} placeholder="Address" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            <label className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-medium text-amber-900">
              <input
                type="checkbox"
                className="mt-1"
                checked={Boolean(settingsDraft.expressMode)}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, expressMode: e.target.checked })}
              />
              <span>
                <strong className="flex items-center gap-1 font-bold text-amber-950">
                  <Zap className="h-3.5 w-3.5 text-amber-600" /> Express Mode (Zero-Tap Auto-Print)
                </strong>
                <span className="mt-0.5 block text-xs text-amber-800">
                  When enabled, you never need to tap &quot;Start Printing&quot;. The moment a customer confirms the pre-print preview, your Windows Agent starts printing automatically.
                </span>
              </span>
            </label>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
              <input type="checkbox" checked={settingsDraft.requirePickupPin} onChange={(e) => setSettingsDraft({ ...settingsDraft, requirePickupPin: e.target.checked })} />
              Require 4-digit Pickup PIN before Collected
            </label>
          </div>
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
            <h3 className="text-base font-bold text-slate-900">Print Pricing (₹)</h3>
            <div className="grid grid-cols-2 gap-3">
              {[
                { key: 'bwSingleA4', label: 'B&W Single (A4)' },
                { key: 'bwDuplexA4', label: 'B&W Duplex (A4 sheet)' },
                { key: 'colorSingleA4', label: 'Color Single (A4)' },
                { key: 'colorDuplexA4', label: 'Color Duplex (A4 sheet)' },
                { key: 'a3Multiplier', label: 'A3 Multiplier' },
                { key: 'legalMultiplier', label: 'Legal Multiplier' },
              ].map((f) => (
                <div key={f.key}>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">{f.label}</label>
                  <input
                    type="number"
                    step="0.25"
                    value={settingsDraft.pricing[f.key as keyof Shop['pricing']] as number}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        pricing: { ...settingsDraft.pricing, [f.key]: parseFloat(e.target.value) || 0 },
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                  />
                </div>
              ))}
            </div>
            <button type="submit" disabled={savingSettings} className="btn-shimmer w-full rounded-xl py-2.5 text-sm font-bold text-white disabled:opacity-50">
              {savingSettings ? 'Saving…' : 'Save Settings to Supabase'}
            </button>
          </div>
        </form>
      )}

      {/* TAB: PRIVACY */}
      {tab === 'privacy' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
            <div>
              <h3 className="flex items-center gap-2 font-bold text-emerald-900">
                <ShieldCheck className="h-5 w-5 text-emerald-600" /> Private Supabase Vault
              </h3>
              <p className="mt-0.5 text-xs text-emerald-800">Files are strictly owner-only via RLS & wiped on pickup or after TTL.</p>
            </div>
            <button onClick={purgeAllExpired} className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white">
              <Trash2 className="h-3.5 w-3.5" /> Purge Expired Now
            </button>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h4 className="mb-3 text-sm font-bold text-slate-900">Audit Trail</h4>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-slate-500">No security events logged yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {auditLogs.map((l) => (
                  <div key={l.id} className="flex flex-wrap justify-between gap-2 py-2.5 text-xs">
                    <span><strong className="mr-2 font-mono">{l.order_no}</strong>{l.detail}</span>
                    <span className="text-[11px] text-slate-400">{new Date(l.created_at).toLocaleString('en-IN')}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PIN Modal */}
      {pinModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={confirmCollectWithPin} className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Verify Pickup PIN</h3>
              <button type="button" onClick={() => setPinModalOrder(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Ask <strong>{pinModalOrder.customerName}</strong> for their 4-digit Pickup PIN on <strong>{pinModalOrder.orderNo}</strong>.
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
              className="mt-4 w-full rounded-xl border-2 border-slate-200 px-4 py-3 text-center font-mono text-2xl font-black tracking-[0.4em] outline-none focus:border-orange-500"
            />
            {pinError && <p className="mt-2 text-center text-xs font-semibold text-rose-600">{pinError}</p>}
            <button type="submit" className="mt-4 w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700">
              Verify & Wipe Files
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
