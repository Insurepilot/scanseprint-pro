'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  QrCode,
  ShieldCheck,
  Printer,
  Zap,
  IndianRupee,
  Wrench,
  Lock,
  Trash2,
  KeyRound,
  BarChart3,
  ArrowRight,
  CheckCircle2,
  MonitorSmartphone,
  Sparkles,
  Download,
  ChevronDown,
  Trophy,
  Clock,
  Smartphone,
  Wifi,
} from 'lucide-react';
import { useLang } from '@/components/LangContext';
import { getSupabaseBrowser } from '@/lib/supabase-browser';

interface InstallerMeta {
  available: boolean;
  filename: string;
  sizeMb?: number;
  directUrl?: string;
}

interface RealShopItem {
  id: string;
  name: string;
  slug: string;
  address: string;
  is_open: boolean;
}

export default function HomePage() {
  const { t } = useLang();
  const [installer, setInstaller] = useState<InstallerMeta>({
    available: false,
    filename: 'ScanSePrint-Pro-Agent-Setup.exe',
  });
  const [realShops, setRealShops] = useState<RealShopItem[]>([]);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    fetch('/api/agent/download?meta=1')
      .then((r) => r.json())
      .then((d: InstallerMeta) => setInstaller(d))
      .catch(() => {});

    const sb = getSupabaseBrowser();
    if (sb) {
      sb.from('shops')
        .select('id, name, slug, address, is_open')
        .order('created_at', { ascending: false })
        .limit(6)
        .then(({ data }) => {
          if (data) setRealShops(data as RealShopItem[]);
        });
    }
  }, []);

  const features = [
    {
      icon: QrCode,
      title: t('Zero-App QR Upload', 'बिना ऐप के QR अपलोड'),
      desc: t(
        'Customers scan your counter QR with any phone camera and upload up to 10 PDFs/photos directly.',
        'कस्टमर किसी भी फोन कैमरे से QR स्कैन करके 10 PDF/फोटो सीधे अपलोड कर सकता है।'
      ),
      color: 'bg-orange-50 text-orange-600 ring-orange-100',
    },
    {
      icon: IndianRupee,
      title: t('0% Commission Direct UPI', '0% कमीशन डायरेक्ट UPI'),
      desc: t(
        'Auto-filled UPI link & dynamic QR pay straight to your personal UPI ID. Cash at counter included.',
        'Exact अमाउंट के साथ सीधा आपकी UPI ID पर पेमेंट। कैश ऑप्शन भी मौजूद।'
      ),
      color: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
    },
    {
      icon: Lock,
      title: t('AES-256-GCM Vault', 'AES-256-GCM एन्क्रिप्शन'),
      desc: t(
        'Every document is encrypted before saving to private storage. Zero public links ever exposed.',
        'हर फाइल सेव होने से पहले AES-256-GCM से लॉक होती है। कोई पब्लिक लिंक नहीं।'
      ),
      color: 'bg-blue-50 text-blue-600 ring-blue-100',
    },
    {
      icon: Trash2,
      title: t('Auto-Delete Privacy', 'ऑटो-डिलीट प्राइवेसी'),
      desc: t(
        'Instant zero-overwrite wipe on pickup, 2h after print/cancel, and 24h hard TTL.',
        'ऑर्डर पिकअप होते ही तुरंत और प्रिंट के 2 घंटे बाद फाइल अपने आप डिलीट।'
      ),
      color: 'bg-rose-50 text-rose-600 ring-rose-100',
    },
    {
      icon: KeyRound,
      title: t('4-Digit Pickup PIN', '4-अंकों का पिकअप पिन'),
      desc: t(
        'Unique pickup PIN per order prevents wrong-file handover at busy Xerox counters.',
        'हर ऑर्डर को यूनिक PIN मिलता है ताकि किसी गलत व्यक्ति को दस्तावेज़ न मिलें।'
      ),
      color: 'bg-amber-50 text-amber-600 ring-amber-100',
    },
    {
      icon: MonitorSmartphone,
      title: t('Windows Auto-Print Agent', 'विंडोज़ ऑटो-प्रिंट एजेंट'),
      desc: t(
        'Free Electron + SumatraPDF .exe tray app with B&W / Color / A3 multi-printer routing.',
        'फ्री Electron + SumatraPDF .exe ऐप से बिना क्लिक किए साइलेंट प्रिंट।'
      ),
      color: 'bg-indigo-50 text-indigo-600 ring-indigo-100',
    },
    {
      icon: BarChart3,
      title: t('Analytics & Stock Alerts', 'एनालिटिक्स व स्टॉक अलर्ट'),
      desc: t(
        'Live revenue chart, UPI vs Cash split, and automatic A4/A3/toner low-stock warnings.',
        'दैनिक कमाई, UPI/कैश रिपोर्ट, और पेपर/टोनर कम होने का ऑटो अलर्ट।'
      ),
      color: 'bg-cyan-50 text-cyan-600 ring-cyan-100',
    },
    {
      icon: Wrench,
      title: t('7 Free Cyber Café Tools', '7 फ्री साइबर कैफे टूल्स'),
      desc: t(
        '100% browser-side: ID Card A4 Arranger, SSC/UPSC KB Resizer, PDF Compress, Merge, Split & more.',
        'ID कार्ड A4 अरेंजर, फोटो/साइन KB रिसाइज़र, PDF कंप्रेसर, मर्जर व स्प्लिटर।'
      ),
      color: 'bg-fuchsia-50 text-fuchsia-600 ring-fuchsia-100',
    },
  ];

  const steps = [
    {
      n: '01',
      title: t('Put your shop QR at the counter', 'काउंटर पर शॉप QR लगाएं'),
      desc: t(
        'Print the ready-made A4 standee from your dashboard. Customers scan it with any camera app—no install needed.',
        'डैशबोर्ड से रेडी A4 QR पोस्टर प्रिंट करें। कस्टमर बिना ऐप के स्कैन करेगा।'
      ),
      accent: 'from-orange-500 to-amber-500',
    },
    {
      n: '02',
      title: t('Customer adds PDF or photo', 'कस्टमर PDF/फोटो अपलोड करे'),
      desc: t(
        'Upload up to 10 files or click a camera photo, pick B&W/Color, duplex, copies, N-up & page range.',
        '10 तक फाइल या कैमरा फोटो अपलोड करें, B&W/कलर, डुप्लेक्स, कॉपी व पेज रेंज चुनें।'
      ),
      accent: 'from-blue-600 to-indigo-600',
    },
    {
      n: '03',
      title: t('Review & direct UPI payment', 'रिव्यू व डायरेक्ट UPI पेमेंट'),
      desc: t(
        'Order arrives live with chime alert, exact calculated price, bulk discount, and 0% commission UPI payment.',
        'साउंड अलर्ट के साथ लाइव ऑर्डर, सही कीमत और 0% कमीशन UPI पेमेंट।'
      ),
      accent: 'from-emerald-500 to-teal-600',
    },
    {
      n: '04',
      title: t('Auto-print, PIN pickup & wipe', 'ऑटो-प्रिंट, PIN पिकअप व डिलीट'),
      desc: t(
        'Windows .exe silently routes to the right printer. Verify 4-digit PIN on handover and files wipe instantly.',
        'विंडोज़ .exe से साइलेंट प्रिंट। PIN वेरीफाई करते ही फाइल सुरक्षित रूप से डिलीट।'
      ),
      accent: 'from-slate-800 to-slate-900',
    },
  ];

  const faqs = [
    {
      q: t('Does the customer need to install any mobile app?', 'क्या कस्टमर को कोई ऐप डाउनलोड करना होगा?'),
      a: t(
        'No! Customers simply scan your counter QR code using Google Lens, iPhone Camera, or Paytm/PhonePe scanner and upload straight from their mobile browser.',
        'नहीं! कस्टमर सिर्फ फोन कैमरे या Google Lens से QR स्कैन करके सीधे ब्राउज़र से फाइल अपलोड करता है।'
      ),
    },
    {
      q: t('Is there any commission on UPI print payments?', 'क्या UPI प्रिंट पेमेंट पर कोई कमीशन लगता है?'),
      a: t(
        '0% commission forever. Customers pay straight to your personal or merchant UPI ID, or pay cash at your counter.',
        'बिल्कुल 0% कमीशन! पैसा सीधा आपकी UPI ID या कैश काउंटर पर आता है।'
      ),
    },
    {
      q: t('How do I configure the Windows .exe Print Agent?', 'Windows .exe प्रिंट एजेंट कैसे सेटअप करें?'),
      a: t(
        'Download the .exe installer from this page, install it (if Windows SmartScreen shows a warning on the unsigned build, click "More info → Run anyway"), open your Dashboard → Print Agent → generate a 6-digit pairing code, enter it in the app, and map your B&W / Color printers.',
        'इस पेज से .exe डाउनलोड कर इंस्टॉल करें (SmartScreen आए तो "More info → Run anyway" दबाएं), डैशबोर्ड → Print Agent से 6-अंकों का कोड लें और ऐप में डालकर प्रिंटर मैप कर लें।'
      ),
    },
    {
      q: t('Are customer Aadhaar/PAN PDFs safe?', 'क्या कस्टमर के आधार/पैन कार्ड सुरक्षित रहते हैं?'),
      a: t(
        'Yes! Every uploaded file is locked with AES-256-GCM encryption before saving, has no public link, and is overwritten & wiped immediately when marked Collected (or within 2–24 hours).',
        'हाँ! हर फाइल AES-256-GCM से एन्क्रिप्ट होती है और ऑर्डर पिकअप होते ही तुरंत ओवरराइट होकर डिलीट हो जाती है।'
      ),
    },
  ];

  const marqueeItems = [
    '⚡ Zero-App QR Print',
    '🔒 AES-256-GCM Encrypted Vault',
    '💰 0% Commission Direct UPI',
    '🖨️ Silent Windows .exe Print Agent',
    '🔑 4-Digit Pickup PIN Security',
    '🧹 Auto-Delete Privacy Engine',
    '📄 ID Card Both-Sides A4 Tool',
    '📷 SSC / UPSC Exact-KB Photo Resizer',
  ];

  return (
    <div className="min-h-screen overflow-x-hidden">
      {/* HERO SECTION */}
      <section className="relative overflow-hidden border-b border-orange-100 bg-[radial-gradient(ellipse_at_top_left,_var(--tw-gradient-stops))] from-orange-100/70 via-[#fffdf9] to-blue-50/60">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-12 lg:py-20">
          {/* Left copy */}
          <div className="animate-fade-up lg:col-span-7">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white/90 px-3.5 py-1.5 text-xs font-bold text-emerald-700 shadow-sm">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse-ring" />
              {t(
                'Built for Indian Xerox Shops, Cyber Cafés & CSCs • ₹0/mo',
                'ज़ेरॉक्स शॉप, साइबर कैफे व CSC के लिए बना • ₹0/महीना'
              )}
            </div>

            <h1 className="text-4xl font-black tracking-tight text-slate-900 sm:text-5xl lg:text-[54px] lg:leading-[1.08]">
              {t('Made for the print counter — ', 'प्रिंट काउंटर के लिए — ')}
              <span className="bg-gradient-to-r from-orange-600 via-orange-500 to-blue-600 bg-clip-text text-transparent">
                {t('clear from scan to pickup.', 'स्कैन से पिकअप तक सुपरफास्ट।')}
              </span>
            </h1>

            <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
              {t(
                'No more WhatsApp Web chaos or virus-filled pen drives. Customers scan your counter QR, pick print settings, pay straight to your UPI ID (0% commission), and your Windows PC prints automatically with AES-256-GCM privacy.',
                'व्हाट्सएप वेब और पेन ड्राइव का झंझट खत्म। कस्टमर QR स्कैन करे, सेटिंग चुने, 0% कमीशन UPI पेमेंट करे और आपका विंडोज़ PC अपने आप प्रिंट कर दे।'
              )}
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/login"
                className="btn-shimmer inline-flex items-center gap-2 rounded-xl px-6 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-orange-500/25"
              >
                <QrCode className="h-4 w-4" />
                {t('Create Free Shop Account', 'फ्री शॉप अकाउंट बनाएं')}
                <ArrowRight className="h-4 w-4" />
              </Link>

              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-white px-5 py-3.5 text-sm font-extrabold text-blue-700 shadow-sm transition hover:-translate-y-0.5 hover:bg-blue-50"
              >
                <Printer className="h-4 w-4" />
                {t('Shop Login / Dashboard', 'शॉप लॉगिन / डैशबोर्ड')}
              </Link>

              <a
                href="/api/agent/download"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-900 bg-slate-900 px-5 py-3.5 text-sm font-extrabold text-white shadow-md transition hover:-translate-y-0.5 hover:bg-slate-800"
              >
                <Download className="h-4 w-4 text-emerald-400" />
                {t('Download Windows .exe', 'विंडोज़ .exe डाउनलोड')}
                {installer.available && installer.sizeMb ? (
                  <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-bold">
                    {installer.sizeMb} MB
                  </span>
                ) : null}
              </a>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-semibold text-slate-600">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                {t('No customer app', 'कस्टमर ऐप नहीं')}
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                {t('0% commission UPI', '0% कमीशन UPI')}
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                {t('Works with HP / Canon / Epson', 'सभी प्रिंटर सपोर्टेड')}
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                {t('Auto-delete in 2–24h', '2–24 घंटे में ऑटो-डिलीट')}
              </span>
            </div>
          </div>

          {/* Right Animated Counter QR Mockup */}
          <div className="animate-fade-up-delay-1 relative mx-auto w-full max-w-sm lg:col-span-5">
            <div className="absolute -inset-4 -z-10 rounded-[2.5rem] bg-gradient-to-tr from-orange-300/35 via-blue-300/25 to-emerald-300/35 blur-2xl" />

            <div className="animate-float rounded-[2rem] border-2 border-slate-900 bg-white p-5 shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-500 text-white">
                    <Printer className="h-4 w-4" />
                  </div>
                  <div className="leading-tight">
                    <p className="text-xs font-black text-slate-900">COUNTER QR STANDEE</p>
                    <p className="text-[10px] font-semibold text-emerald-600 flex items-center gap-1">
                      <Wifi className="h-2.5 w-2.5" /> Agent Online
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-700">
                  LIVE
                </span>
              </div>

              {/* Animated Scanning QR Box */}
              <div className="relative mx-auto my-5 w-48 overflow-hidden rounded-2xl border-4 border-orange-500 bg-slate-50 p-4 text-center">
                <QrCode className="mx-auto h-36 w-36 text-slate-900" strokeWidth={1.6} />
                {/* Animated Laser Scan Beam */}
                <div className="animate-scan-beam pointer-events-none absolute left-2 right-2 h-1 rounded-full bg-gradient-to-r from-transparent via-emerald-500 to-transparent shadow-[0_0_12px_rgba(16,185,129,0.9)]" />
              </div>

              <div className="grid grid-cols-2 gap-2 text-center text-xs">
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <p className="text-[10px] font-bold uppercase text-slate-500">B&W A4</p>
                  <p className="text-lg font-black text-slate-900">₹2</p>
                </div>
                <div className="rounded-xl bg-blue-50 p-2.5">
                  <p className="text-[10px] font-bold uppercase text-blue-700">Color A4</p>
                  <p className="text-lg font-black text-blue-800">₹10</p>
                </div>
              </div>

              {/* Live Order Toast Preview */}
              <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-left">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
                  <Smartphone className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1 leading-tight">
                  <p className="truncate text-[11px] font-bold text-emerald-950">
                    Order SP-1042 · Paid ₹12 via UPI
                  </p>
                  <p className="text-[10px] text-emerald-700">
                    PIN 4829 → Routing to HP LaserJet…
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Scrolling Highlights Ticker */}
        <div className="overflow-hidden border-t border-orange-100 bg-slate-900 py-2.5 text-xs font-bold text-white">
          <div className="animate-marquee gap-10">
            {[...marqueeItems, ...marqueeItems].map((txt, i) => (
              <span key={i} className="inline-flex shrink-0 items-center gap-2 tracking-wide text-slate-200">
                {txt}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* 4-STEP FLOW */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="mx-auto mb-10 max-w-2xl text-center">
          <span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-bold text-orange-700">
            {t('HOW IT WORKS', 'कैसे काम करता है')}
          </span>
          <h2 className="mt-3 text-3xl font-black text-slate-900">
            {t('From phone scan to printed sheet in seconds', 'फोन स्कैन से प्रिंट आउट तक सेकंडों में')}
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s) => (
            <div
              key={s.n}
              className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition duration-300 hover:-translate-y-1.5 hover:border-orange-200 hover:shadow-lg"
            >
              <div
                className={`mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ${s.accent} text-xs font-black text-white shadow-sm transition group-hover:scale-110`}
              >
                {s.n}
              </div>
              <h3 className="text-base font-extrabold text-slate-900">{s.title}</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* WINDOWS .EXE DOWNLOAD SECTION */}
      <section id="windows-app" className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="overflow-hidden rounded-3xl border border-blue-200 bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 p-7 text-white shadow-2xl sm:p-10">
          <div className="grid items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-emerald-300">
                <MonitorSmartphone className="h-3.5 w-3.5" />
                {t('Free Windows 10 / 11 Desktop Agent', 'फ्री विंडोज़ 10 / 11 डेस्कटॉप एजेंट')}
              </div>
              <h2 className="mt-3 text-2xl font-black sm:text-3xl">
                {t(
                  'Download ScanSePrint Pro Agent (.exe) & Enable Auto-Printing',
                  'ScanSePrint Pro Agent (.exe) डाउनलोड करें और ऑटो-प्रिंट चालू करें'
                )}
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300">
                {t(
                  'Install once on your shop counter PC. It sits quietly in the system tray, receives paid orders in real time, routes B&W to your laser printer and Color to ink-tank automatically, and wipes temporary files right after printing.',
                  'अपनी दुकान के कंप्यूटर पर एक बार इंस्टॉल करें। यह सिस्टम ट्रे में चलता है, ऑर्डर आते ही सही प्रिंटर पर साइलेंट प्रिंट भेजता है और टेम्प फाइल तुरंत डिलीट कर देता है।'
                )}
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <a
                  href="/api/agent/download"
                  className="btn-shimmer inline-flex items-center gap-2 rounded-xl px-6 py-3.5 text-sm font-extrabold text-white shadow-lg"
                >
                  <Download className="h-4 w-4" />
                  {installer.available
                    ? t('Download Setup (.exe)', 'Setup (.exe) डाउनलोड करें')
                    : t('Download Installer (.exe)', 'इंस्टॉलर (.exe) डाउनलोड')}
                  {installer.available && installer.sizeMb ? ` · ${installer.sizeMb} MB` : ''}
                </a>
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3.5 text-sm font-bold text-white transition hover:bg-white/20"
                >
                  <KeyRound className="h-4 w-4 text-orange-300" />
                  {t('Get 6-Digit Pairing Code', '6-अंकों का पेयरिंग कोड लें')}
                </Link>
              </div>

              <p className="mt-3 text-[11px] text-slate-400">
                {installer.available
                  ? '✓ Verified installer ready on this server · Unsigned community build (if SmartScreen appears, click "More info → Run anyway").'
                  : 'Installer builds via agent/npm run build:win and serves automatically from /downloads/ScanSePrint-Pro-Agent-Setup.exe.'}
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-sm lg:col-span-5">
              <p className="mb-3 text-xs font-bold uppercase tracking-wider text-orange-300">
                3-Step Easy Setup
              </p>
              <ol className="space-y-3 text-xs text-slate-200">
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-orange-500 font-black text-white">1</span>
                  <span>Download & run <strong>ScanSePrint-Pro-Agent-Setup.exe</strong> on Windows 10/11.</span>
                </li>
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-500 font-black text-white">2</span>
                  <span>Open <strong>Dashboard → Print Agent</strong> and generate a <strong>6-digit pairing code</strong>.</span>
                </li>
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 font-black text-white">3</span>
                  <span>Enter the code, map your B&W / Color / A3 printers, and you are live!</span>
                </li>
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* FEATURES GRID */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="mb-8 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-bold text-blue-700">
              {t('ALL FEATURES INCLUDED', 'सभी एडवांस फीचर्स शामिल')}
            </span>
            <h2 className="mt-2 text-3xl font-black text-slate-900">
              {t('Everything you need — completely free', 'हर ज़रूरी टूल — बिल्कुल मुफ्त')}
            </h2>
          </div>
          <Link href="/tools" className="text-sm font-bold text-orange-600 hover:underline">
            {t('Explore 7 Free Tools →', '7 फ्री टूल्स देखें →')}
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => {
            const Icon = f.icon;
            return (
              <div
                key={f.title}
                className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-lg"
              >
                <div
                  className={`mb-3 inline-flex h-11 w-11 items-center justify-center rounded-xl ring-1 transition group-hover:scale-110 ${f.color}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-sm font-extrabold text-slate-900">{f.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{f.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* PRICING + LEADERBOARD */}
      <section className="border-y border-orange-100 bg-orange-50/40 py-14">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-12">
          {/* Pricing Comparison */}
          <div className="lg:col-span-7">
            <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700">
              {t('0% COMMISSION PRICING', '0% कमीशन प्राइसिंग')}
            </span>
            <h2 className="mt-2 text-2xl font-black text-slate-900 sm:text-3xl">
              {t('Why pay monthly subscriptions?', 'महीने का चार्ज क्यों दें?')}
            </h2>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <div className="relative rounded-3xl border-2 border-orange-500 bg-white p-6 shadow-xl">
                <span className="absolute -top-3 right-5 rounded-full bg-orange-500 px-3 py-0.5 text-[10px] font-black text-white">
                  RECOMMENDED
                </span>
                <p className="text-xs font-bold uppercase text-orange-600">ScanSePrint Pro Self-Host</p>
                <p className="mt-2 text-4xl font-black text-slate-900">
                  ₹0<span className="text-sm font-semibold text-slate-500"> / month</span>
                </p>
                <ul className="mt-4 space-y-2 text-xs font-medium text-slate-700">
                  <li>✅ Unlimited QR print orders</li>
                  <li>✅ 0% commission Direct UPI + Cash</li>
                  <li>✅ AES-256-GCM Vault + 4-digit PIN</li>
                  <li>✅ Free Windows .exe Auto-Print Agent</li>
                  <li>✅ All 7 Cyber Café Browser Tools</li>
                  <li>✅ Supabase + Cloudflare free tier ready</li>
                </ul>
                <Link
                  href="/dashboard"
                  className="btn-shimmer mt-5 block w-full rounded-xl py-2.5 text-center text-xs font-extrabold text-white"
                >
                  Start Using Free →
                </Link>
              </div>

              <div className="rounded-3xl border border-slate-200 bg-slate-50 p-6 opacity-90">
                <p className="text-xs font-bold uppercase text-slate-500">Typical Paid Platforms</p>
                <p className="mt-2 text-4xl font-black text-slate-700">
                  ₹149<span className="text-sm font-semibold text-slate-400"> / month</span>
                </p>
                <ul className="mt-4 space-y-2 text-xs font-medium text-slate-500">
                  <li>• ₹649–₹1,788/year recurring fee</li>
                  <li>• Locked into vendor dashboard</li>
                  <li>• Usually no Pickup PIN verification</li>
                  <li>• Usually no paper/ink stock alerts</li>
                  <li>• Closed source customization</li>
                </ul>
              </div>
            </div>
          </div>

          {/* Real Registered Shops (Live from Supabase — Zero Demo Data!) */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-emerald-500" />
                <h3 className="text-base font-black text-slate-900">
                  {t('Registered Print Shops (Live)', 'रजिस्टर्ड प्रिंट शॉप्स (लाइव)')}
                </h3>
              </div>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                {realShops.length} Live
              </span>
            </div>
            {realShops.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-orange-200 bg-orange-50/40 p-6 text-center">
                <QrCode className="mx-auto h-8 w-8 text-orange-500" />
                <p className="mt-2 text-xs font-bold text-slate-800">
                  {t('No demo shops — 100% real database!', 'कोई डेमो डेटा नहीं — 100% असली डेटाबेस!')}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {t('Be the first shop to sign up and appear live here.', 'पहले साइनअप करके अपनी शॉप लाइव करें।')}
                </p>
                <Link
                  href="/login"
                  className="btn-shimmer mt-3 inline-flex rounded-lg px-4 py-2 text-xs font-bold text-white"
                >
                  Create Shop #1 →
                </Link>
              </div>
            ) : (
              <div className="space-y-2.5">
                {realShops.map((row) => (
                  <Link
                    key={row.id}
                    href={`/s/${row.slug}`}
                    className="flex items-center justify-between rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3 transition hover:border-orange-200 hover:bg-orange-50/40"
                  >
                    <div>
                      <p className="text-xs font-bold text-slate-900">{row.name}</p>
                      <p className="text-[11px] text-slate-500">{row.address || `/s/${row.slug}`}</p>
                    </div>
                    <span className={`rounded-lg px-2 py-1 text-[10px] font-black ${row.is_open ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>
                      {row.is_open ? 'OPEN' : 'CLOSED'}
                    </span>
                  </Link>
                ))}
              </div>
            )}
            <p className="mt-4 flex items-center gap-1.5 text-[11px] text-slate-500">
              <Clock className="h-3.5 w-3.5 text-emerald-500" />
              Powered live by Supabase PostgreSQL (ap-south-1 Mumbai).
            </p>
          </div>
        </div>
      </section>

      {/* FAQ ACCORDION */}
      <section className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
        <div className="mb-8 text-center">
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
            PRINT SHOP FAQ
          </span>
          <h2 className="mt-2 text-2xl font-black text-slate-900 sm:text-3xl">
            {t('Common Questions', 'अक्सर पूछे जाने वाले सवाल')}
          </h2>
        </div>

        <div className="space-y-3">
          {faqs.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={idx}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition"
              >
                <button
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between px-5 py-4 text-left text-sm font-bold text-slate-900 hover:bg-slate-50"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-orange-600 transition-transform duration-300 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="border-t border-slate-100 px-5 py-3.5 text-xs leading-relaxed text-slate-600 animate-fade-up">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* FOOTER */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-8 text-xs text-slate-500 sm:flex-row sm:px-6">
          <p className="flex items-center gap-1.5 font-semibold text-slate-700">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            ScanSePrint Pro — ₹0/month Open Print Automation Suite
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/login" className="hover:text-orange-600">Login / Sign Up</Link>
            <Link href="/dashboard" className="hover:text-orange-600">Dashboard</Link>
            <Link href="/tools" className="hover:text-orange-600">Free Tools</Link>
            <a href="/api/agent/download" className="inline-flex items-center gap-1 font-bold text-blue-700 hover:underline">
              <Zap className="h-3.5 w-3.5" /> Windows .exe
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
