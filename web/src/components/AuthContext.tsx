'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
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

  const ensureAndLoadShop = useCallback(
    async (activeUser: User | null): Promise<Shop | null> => {
      if (!supabase || !activeUser) {
        setShop(null);
        return null;
      }

      // 1. Check if owner already has a shop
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

      // 2. If user just confirmed email after signing up with pending_shop metadata, auto-create it!
      const meta = activeUser.user_metadata || {};
      if (meta.pending_shop_name) {
        const baseSlug =
          slugifyShopName(meta.pending_shop_slug || meta.pending_shop_name) ||
          `shop-${activeUser.id.slice(0, 6)}`;
        const uniqueSlug = `${baseSlug}-${Math.random().toString(36).slice(2, 5)}`;

        const { data: created, error } = await supabase
          .from('shops')
          .insert({
            owner_id: activeUser.id,
            slug: meta.pending_shop_slug || baseSlug,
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

        if (!error && created) {
          const mapped = rowToShop(created);
          setShop(mapped);
          return mapped;
        }

        // Retry with unique slug if slug already taken
        if (error?.code === '23505') {
          const { data: retry } = await supabase
            .from('shops')
            .insert({
              owner_id: activeUser.id,
              slug: uniqueSlug,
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
          if (retry) {
            const mapped = rowToShop(retry);
            setShop(mapped);
            return mapped;
          }
        }
      }

      setShop(null);
      return null;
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
        setSession(newSession);
        setUser(newSession?.user ?? null);
        if (newSession?.user) {
          await ensureAndLoadShop(newSession.user);
        } else {
          setShop(null);
        }
        setLoading(false);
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
