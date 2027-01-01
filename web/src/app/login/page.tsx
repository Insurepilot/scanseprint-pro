'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Printer,
  Mail,
  Lock,
  Store,
  User,
  Phone,
  IndianRupee,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { getSupabaseBrowser, slugifyShopName } from '@/lib/supabase-browser';
import { useAuth } from '@/components/AuthContext';
import { useLang } from '@/components/LangContext';

type Mode = 'login' | 'signup';

export default function LoginPage() {
  const router = useRouter();
  const { user, loading, refreshShop } = useAuth();
  const { t } = useLang();

  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Signup shop fields
  const [ownerName, setOwnerName] = useState('');
  const [shopName, setShopName] = useState('');
  const [shopSlug, setShopSlug] = useState('');
  const [phone, setPhone] = useState('');
  const [upiId, setUpiId] = useState('');
  const [address, setAddress] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!loading && user) {
      router.replace('/dashboard');
    }
  }, [loading, user, router]);

  function handleShopNameChange(val: string) {
    setShopName(val);
    setShopSlug(slugifyShopName(val));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const supabase = getSupabaseBrowser();
    if (!supabase) {
      setError('Supabase Auth is not configured on this server yet.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'login') {
        const { error: err } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (err) throw err;
        await refreshShop();
        router.push('/dashboard');
      } else {
        const cleanSlug = slugifyShopName(shopSlug || shopName);
        if (!shopName.trim() || !cleanSlug) {
          throw new Error('Please enter a valid Shop Name.');
        }
        if (password.length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }

        const { data, error: err } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: ownerName.trim(),
              phone: phone.trim(),
              upi_id: upiId.trim(),
              address: address.trim(),
              pending_shop_name: shopName.trim(),
              pending_shop_slug: cleanSlug,
            },
          },
        });
        if (err) throw err;

        // If session returned immediately (email confirm off), create real shop row right now
        if (data.session && data.user) {
          const { data: existingMine } = await supabase
            .from('shops')
            .select('id')
            .eq('owner_id', data.user.id)
            .limit(1)
            .maybeSingle();

          if (!existingMine) {
            let { error: shopErr } = await supabase.from('shops').insert({
              owner_id: data.user.id,
              slug: cleanSlug,
              name: shopName.trim(),
              owner_name: ownerName.trim(),
              phone: phone.trim(),
              upi_id: upiId.trim(),
              address: address.trim(),
              tagline: 'Fast QR Print • B&W • Color • Instant Pickup',
              is_open: true,
            });
            if (shopErr?.code === '23505') {
              const retry = await supabase.from('shops').insert({
                owner_id: data.user.id,
                slug: `${cleanSlug}-${Math.random().toString(36).slice(2, 6)}`,
                name: shopName.trim(),
                owner_name: ownerName.trim(),
                phone: phone.trim(),
                upi_id: upiId.trim(),
                address: address.trim(),
                tagline: 'Fast QR Print • B&W • Color • Instant Pickup',
                is_open: true,
              });
              shopErr = retry.error;
            }
            if (shopErr) throw shopErr;
          }
          await refreshShop();
          router.push('/dashboard');
        } else {
          setSuccessMsg(
            t(
              'Account created! Please check your email inbox (and Spam/Promotions folder) and click Verify to activate your shop dashboard.',
              'अकाउंट बन गया! कृपया ईमेल इनबॉक्स (या Spam फोल्डर) में जाकर Verify लिंक पर क्लिक करें, फिर लॉगिन करें।'
            )
          );
          setMode('login');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-[82vh] max-w-5xl items-center px-4 py-10 sm:px-6">
      <div className="grid w-full overflow-hidden rounded-3xl border border-orange-100 bg-white shadow-xl lg:grid-cols-12">
        {/* Left brand panel */}
        <div className="flex flex-col justify-between bg-gradient-to-br from-slate-900 via-blue-950 to-orange-950 p-8 text-white lg:col-span-5">
          <div>
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-orange-500 text-white shadow-lg">
              <Printer className="h-6 w-6" />
            </div>
            <h1 className="mt-5 text-2xl font-black leading-tight sm:text-3xl">
              {t('Create Your Real QR Print Counter', 'अपना असली QR प्रिंट काउंटर शुरू करें')}
            </h1>
            <p className="mt-3 text-sm text-slate-300">
              {t(
                'Zero demo data. Your own private Supabase-powered dashboard, unique QR link, direct 0% commission UPI, and Windows .exe auto-print agent.',
                'कोई डेमो डेटा नहीं। आपका अपना रियल शॉप डैशबोर्ड, यूनिक QR लिंक, 0% कमीशन UPI और विंडोज़ .exe ऑटो-प्रिंट एजेंट।'
              )}
            </p>
          </div>

          <ul className="mt-8 space-y-2.5 text-xs font-medium text-slate-200">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              Real Supabase Auth & Row-Level Security (RLS)
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              Your own custom link: /s/your-shop-name
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              Private Storage Vault + Auto-Delete Cleanup
            </li>
          </ul>
        </div>

        {/* Right form panel */}
        <div className="p-6 sm:p-8 lg:col-span-7">
          <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`rounded-lg py-2 text-sm font-bold transition ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {t('Sign In', 'लॉगिन करें')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError('');
              }}
              className={`rounded-lg py-2 text-sm font-bold transition ${
                mode === 'signup'
                  ? 'bg-white text-orange-600 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {t('Create Shop Account', 'नया शॉप अकाउंट')}
            </button>
          </div>

          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      {t('Owner Name *', 'मालिक का नाम *')}
                    </label>
                    <div className="relative">
                      <User className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                      <input
                        required
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                        placeholder="e.g. Rajesh Kumar"
                        className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-orange-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      {t('Mobile / WhatsApp *', 'मोबाइल नंबर *')}
                    </label>
                    <div className="relative">
                      <Phone className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                      <input
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="9876543210"
                        className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-orange-500"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    {t('Shop Name *', 'दुकान का नाम *')}
                  </label>
                  <div className="relative">
                    <Store className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      required
                      value={shopName}
                      onChange={(e) => handleShopNameChange(e.target.value)}
                      placeholder="e.g. Gupta Xerox & Online Center"
                      className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-orange-500"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      QR URL Slug *
                    </label>
                    <input
                      required
                      value={shopSlug}
                      onChange={(e) => setShopSlug(slugifyShopName(e.target.value))}
                      placeholder="gupta-xerox-center"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs outline-none focus:border-orange-500 focus:bg-white"
                    />
                    <p className="mt-0.5 text-[10px] text-slate-400">
                      /s/{shopSlug || 'your-shop'}
                    </p>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      UPI ID (optional)
                    </label>
                    <div className="relative">
                      <IndianRupee className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                      <input
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        placeholder="yourshop@ybl"
                        className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 font-mono text-xs outline-none focus:border-orange-500"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Shop Address (optional)
                  </label>
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Market Road, City, State"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-orange-500"
                  />
                </div>
              </>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Email *
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="shopowner@gmail.com"
                  className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-orange-500"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Password *
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  required
                  type="password"
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-orange-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="btn-shimmer flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-extrabold text-white shadow-lg shadow-orange-500/20 disabled:opacity-60"
            >
              {busy ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowRight className="h-4 w-4" />
              )}
              {mode === 'login'
                ? t('Sign In to Dashboard', 'डैशबोर्ड में लॉगिन करें')
                : t('Create Free Shop Account', 'फ्री शॉप अकाउंट बनाएं')}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-slate-500">
            <Link href="/" className="font-semibold text-blue-700 hover:underline">
              ← Back to Home
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
