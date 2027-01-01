'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Printer,
  QrCode,
  LayoutDashboard,
  Wrench,
  Globe,
  Download,
  LogIn,
  LogOut,
} from 'lucide-react';
import { useLang } from './LangContext';
import { useAuth } from './AuthContext';

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { lang, toggleLang, t } = useLang();
  const { user, shop, signOut } = useAuth();

  const navItems = [
    { href: '/', label: t('Home', 'होम'), icon: Printer },
    ...(shop
      ? [{ href: `/s/${shop.slug}`, label: t('My Shop QR', 'मेरा QR'), icon: QrCode }]
      : []),
    ...(user
      ? [{ href: '/dashboard', label: t('Dashboard', 'डैशबोर्ड'), icon: LayoutDashboard }]
      : []),
    { href: '/tools', label: t('Free Tools', 'फ्री टूल्स'), icon: Wrench },
  ];

  async function handleLogout() {
    await signOut();
    router.push('/');
  }

  return (
    <header className="sticky top-0 z-40 border-b border-orange-100/90 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2.5 whitespace-nowrap">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 text-white shadow-md shadow-orange-500/20 transition hover:scale-105">
            <Printer className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-1.5 text-[15px] font-extrabold text-slate-900">
              <span>ScanSePrint</span>
              <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-black text-emerald-700">
                FREE
              </span>
            </div>
            <p className="hidden text-[10px] font-medium text-slate-500 lg:block">
              {t('Scan · Upload · Pay · Auto-Print', 'स्कैन · अपलोड · पे · ऑटो-प्रिंट')}
            </p>
          </div>
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {navItems.map((item) => {
            const active =
              item.href === '/'
                ? pathname === '/'
                : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold transition ${
                  active
                    ? 'bg-orange-50 text-orange-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <a
            href="/api/agent/download"
            className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 transition hover:bg-blue-100 lg:inline-flex"
            title="Download Windows Print Agent (.exe)"
          >
            <Download className="h-3.5 w-3.5" />
            {t('Windows App', 'विंडोज़ ऐप')}
          </a>

          <button
            onClick={toggleLang}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
            title="Switch Language"
          >
            <Globe className="h-3.5 w-3.5 text-orange-600" />
            {lang === 'en' ? 'हिंदी' : 'EN'}
          </button>

          {user ? (
            <button
              onClick={handleLogout}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-rose-50 hover:text-rose-600"
            >
              <LogOut className="h-3.5 w-3.5" />
              {t('Sign Out', 'लॉगआउट')}
            </button>
          ) : (
            <Link
              href="/login"
              className="btn-shimmer inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-bold text-white shadow-sm"
            >
              <LogIn className="h-3.5 w-3.5" />
              {t('Login / Sign Up', 'लॉगिन / साइनअप')}
            </Link>
          )}
        </div>
      </div>

      {/* Mobile bottom scroll nav */}
      <div className="flex gap-1 overflow-x-auto border-t border-slate-100 px-3 py-1.5 md:hidden">
        {navItems.map((item) => {
          const active =
            item.href === '/'
              ? pathname === '/'
              : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                active
                  ? 'bg-orange-50 text-orange-700'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </Link>
          );
        })}
        <a
          href="/api/agent/download"
          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700"
        >
          <Download className="h-3.5 w-3.5" />
          .exe App
        </a>
      </div>
    </header>
  );
}
