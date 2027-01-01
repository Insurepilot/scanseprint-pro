-- =============================================================================
-- ScanSePrint Pro — Production Supabase Free Tier (₹0/month) Schema
-- Paste and run this inside Supabase Dashboard → SQL Editor
-- =============================================================================

create extension if not exists "pgcrypto";

-- 1. Shops Table
create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete cascade,
  slug text unique not null,
  name text not null,
  tagline text default '',
  owner_name text default '',
  phone text default '',
  address text default '',
  upi_id text default '',
  is_open boolean not null default true,
  open_hours text default '8:00 AM - 9:30 PM',
  auto_print_paid boolean not null default false,
  require_pickup_pin boolean not null default true,
  max_files_per_order int not null default 10,
  max_file_size_mb int not null default 20,
  pricing jsonb not null default '{
    "bwSingleA4": 2,
    "bwDuplexA4": 3,
    "colorSingleA4": 10,
    "colorDuplexA4": 18,
    "a3Multiplier": 2,
    "legalMultiplier": 1.25,
    "bulkDiscounts": [
      {"minSheets": 20, "discountPercent": 10},
      {"minSheets": 50, "discountPercent": 15}
    ]
  }'::jsonb,
  stock jsonb not null default '{
    "a4Sheets": 500,
    "a3Sheets": 100,
    "legalSheets": 150,
    "lowPaperThreshold": 100,
    "bwTonerPercent": 100,
    "colorInkPercent": 100,
    "lowInkThreshold": 20
  }'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Orders Table
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_no text unique not null,
  pickup_pin text not null,
  shop_id uuid not null references public.shops(id) on delete cascade,
  customer_name text not null default 'Walk-in Customer',
  customer_phone text default '',
  notes text default '',
  payment_method text not null check (payment_method in ('upi', 'cash')),
  payment_status text not null default 'pending' check (payment_status in ('pending', 'awaiting_verify', 'paid', 'failed')),
  utr_number text default '',
  status text not null default 'queued' check (status in ('queued', 'printing', 'printed', 'collected', 'cancelled')),
  raw_subtotal numeric(10,2) not null default 0,
  discount_percent numeric(5,2) not null default 0,
  discount_amount numeric(10,2) not null default 0,
  total_amount numeric(10,2) not null default 0,
  total_pages int not null default 0,
  total_sheets int not null default 0,
  bw_sheets int not null default 0,
  color_sheets int not null default 0,
  stock_deducted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  printed_at timestamptz,
  collected_at timestamptz,
  cancelled_at timestamptz,
  files_purged_at timestamptz,
  purge_reason text
);

create index if not exists idx_orders_shop_status on public.orders(shop_id, status);
create index if not exists idx_orders_created_at on public.orders(created_at desc);

-- 3. Order Files Table (Encrypted Blobs stored privately in Storage/R2)
create table if not exists public.order_files (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  original_name text not null,
  mime_type text not null,
  size_bytes bigint not null default 0,
  total_pages int not null default 1,
  copies int not null default 1,
  color_mode text not null check (color_mode in ('bw', 'color')),
  duplex boolean not null default false,
  paper_size text not null default 'A4' check (paper_size in ('A4', 'A3', 'Legal')),
  page_range text not null default 'all',
  orientation text not null default 'portrait' check (orientation in ('portrait', 'landscape')),
  n_up int not null default 1 check (n_up in (1, 2, 4)),
  selected_pages_count int not null default 1,
  physical_sheets int not null default 1,
  subtotal numeric(10,2) not null default 0,
  storage_path text,
  enc_iv text,
  enc_auth_tag text,
  encrypted boolean not null default true,
  deleted_at timestamptz
);

create index if not exists idx_order_files_order on public.order_files(order_id);

-- 4. Windows Desktop Agents
create table if not exists public.agents (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  device_name text not null,
  token_hash text not null unique,
  printers jsonb not null default '[]'::jsonb,
  printer_map jsonb not null default '{"bw":"","color":"","a3":"","legal":""}'::jsonb,
  paused boolean not null default false,
  app_version text default '1.0.0',
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- 5. Short-lived 6-digit Pairing Codes
create table if not exists public.pairing_codes (
  code text primary key,
  shop_id uuid not null references public.shops(id) on delete cascade,
  expires_at timestamptz not null,
  used boolean not null default false
);

-- 6. Privacy & Encryption Audit Trail
create table if not exists public.privacy_audit_logs (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references public.shops(id) on delete cascade,
  order_no text not null,
  action text not null,
  detail text not null,
  created_at timestamptz not null default now()
);

-- =============================================================================
-- Row Level Security (RLS)
-- =============================================================================
alter table public.shops enable row level security;
alter table public.orders enable row level security;
alter table public.order_files enable row level security;
alter table public.agents enable row level security;
alter table public.pairing_codes enable row level security;
alter table public.privacy_audit_logs enable row level security;

-- Public can read active shop profile by slug (for QR upload page)
create policy "public_read_shops" on public.shops
  for select using (true);

-- Only shop owners can modify their own shop
create policy "owner_manage_shops" on public.shops
  for all using (auth.uid() = owner_id);

-- Only shop owners can read/manage their orders, files, agents, and audit logs
create policy "owner_manage_orders" on public.orders
  for all using (
    shop_id in (select id from public.shops where owner_id = auth.uid())
  );

create policy "owner_manage_order_files" on public.order_files
  for all using (
    order_id in (
      select o.id from public.orders o
      join public.shops s on s.id = o.shop_id
      where s.owner_id = auth.uid()
    )
  );

create policy "owner_manage_agents" on public.agents
  for all using (
    shop_id in (select id from public.shops where owner_id = auth.uid())
  );

create policy "owner_manage_pairing_codes" on public.pairing_codes
  for all using (
    shop_id in (select id from public.shops where owner_id = auth.uid())
  );

create policy "owner_read_audit_logs" on public.privacy_audit_logs
  for select using (
    shop_id in (select id from public.shops where owner_id = auth.uid())
  );

-- Enable Realtime on orders & agents
alter publication supabase_realtime add table public.orders;
alter publication supabase_realtime add table public.agents;

-- Private Storage Bucket (run once; Public MUST stay false)
insert into storage.buckets (id, name, public)
values ('print-vault', 'print-vault', false)
on conflict (id) do nothing;
