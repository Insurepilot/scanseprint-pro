'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { getSupabaseBrowser, rowToShop, slugifyShopName } from '@/lib/supabase-browser';
import { Shop } from '@/lib/types';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  shop: Shop | null;
  loading: boolean;
  supabaseReady: boolean;
  refreshShop: () => Promise<Shop | null>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  session: null,
  shop: null,
  loading: true,
  supabaseReady: false,
  refreshShop: async () => null,
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [loading, setLoading] = useState(true);
  const supabase = getSupabaseBrowser();

  // Prevent concurrent getSession() + onAuthStateChange() double-inserts
  const inFlightRef = useRef<Promise<Shop | null> | null>(null);

  const ensureAndLoadShop = useCallback(
    async (activeUser: User | null): Promise<Shop | null> => {
      if (!supabase || !activeUser) {
        setShop(null);
        return null;
      }

      if (inFlightRef.current) {
        return inFlightRef.current;
      }

      const work = (async (): Promise<Shop | null> => {
        try {
          // 1. Always look up existing shop for this owner first
          const { data: existing } = await supabase
            .from('shops')
            .select('*')
            .eq('owner_id', activeUser.id)
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle();

          if (existing) {
            const mapped = rowToShop(existing);
            setShop(mapped);
            return mapped;
          }

          // 2. If signed up with pending shop metadata, auto-create once
          const meta = activeUser.user_metadata || {};
          if (meta.pending_shop_name) {
            const baseSlug =
              slugifyShopName(meta.pending_shop_slug || meta.pending_shop_name) ||
              `shop-${activeUser.id.slice(0, 6)}`;

            const tryInsert = async (slugToUse: string) =>
              supabase
                .from('shops')
                .insert({
                  owner_id: activeUser.id,
                  slug: slugToUse,
                  name: meta.pending_shop_name,
                  owner_name: meta.full_name || '',
                  phone: meta.phone || '',
                  upi_id: meta.upi_id || '',
                  address: meta.address || '',
                  tagline: 'Fast QR Print • B&W • Color • Instant Pickup',
                  is_open: true,
                })
                .select('*')
                .maybeSingle();

            let { data: created, error } = await tryInsert(baseSlug);

            // Re-check owner first in case another tab/event just inserted it
            if (error?.code === '23505') {
              const { data: mineNow } = await supabase
                .from('shops')
                .select('*')
                .eq('owner_id', activeUser.id)
                .order('created_at', { ascending: true })
                .limit(1)
                .maybeSingle();

              if (mineNow) {
                const mapped = rowToShop(mineNow);
                setShop(mapped);
                return mapped;
              }

              // Slug taken by another shop — append short unique suffix
              const uniqueSlug = `${baseSlug}-${activeUser.id.slice(0, 4)}`;
              const retry = await tryInsert(uniqueSlug);
              created = retry.data;
              error = retry.error;
            }

            if (!error && created) {
              const mapped = rowToShop(created);
              setShop(mapped);
              return mapped;
            }
          }

          setShop(null);
          return null;
        } finally {
          inFlightRef.current = null;
        }
      })();

      inFlightRef.current = work;
      return work;
    },
    [supabase]
  );

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setUser(data.session?.user ?? null);
      if (data.session?.user) {
        await ensureAndLoadShop(data.session.user);
      }
      if (mounted) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      async (_event, newSession) => {
        if (!mounted) return;
        setSession(newSession);
        setUser(newSession?.user ?? null);
        if (newSession?.user) {
          await ensureAndLoadShop(newSession.user);
        } else {
          setShop(null);
        }
        if (mounted) setLoading(false);
      }
    );

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [supabase, ensureAndLoadShop]);

  const refreshShop = useCallback(async () => {
    return ensureAndLoadShop(user);
  }, [ensureAndLoadShop, user]);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setUser(null);
    setSession(null);
    setShop(null);
  }, [supabase]);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        shop,
        loading,
        supabaseReady: Boolean(supabase),
        refreshShop,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
