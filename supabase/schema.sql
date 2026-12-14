-- Rupanjali Diagnostic Enterprises: secure cloud foundation
-- Run in the owner's Supabase SQL Editor. Do not put service_role keys in the browser.
create extension if not exists pgcrypto;

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 160),
  created_at timestamptz not null default now()
);

create table if not exists public.memberships (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','staff')),
  created_at timestamptz not null default now(),
  primary key (organization_id,user_id)
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  sku text,
  name text not null,
  category text,
  unit text not null default 'pcs',
  hsn_code text,
  gst_rate numeric(5,2) not null default 0 check (gst_rate between 0 and 100),
  purchase_price numeric(14,2) not null default 0 check (purchase_price >= 0),
  sale_price numeric(14,2) not null default 0 check (sale_price >= 0),
  quantity numeric(14,3) not null default 0,
  reorder_level numeric(14,3) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id,sku)
);

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  phone text,
  email text,
  billing_address text,
  gstin text,
  created_at timestamptz not null default now()
);

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  phone text,
  email text,
  address text,
  gstin text,
  created_at timestamptz not null default now()
);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  invoice_number text not null,
  invoice_date date not null default current_date,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name_snapshot text not null,
  customer_gstin_snapshot text,
  place_of_supply text,
  supply_type text not null default 'intra_state' check (supply_type in ('intra_state','inter_state','non_gst')),
  subtotal numeric(14,2) not null default 0,
  cgst numeric(14,2) not null default 0,
  sgst numeric(14,2) not null default 0,
  igst numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  status text not null default 'issued' check (status in ('draft','issued','cancelled')),
  notes text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (organization_id,invoice_number)
);

create table if not exists public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  description text not null,
  hsn_code text,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  gst_rate numeric(5,2) not null default 0 check (gst_rate between 0 and 100),
  line_total numeric(14,2) not null check (line_total >= 0)
);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  movement_type text not null check (movement_type in ('purchase','sale','adjustment','return')),
  quantity_change numeric(14,3) not null check (quantity_change <> 0),
  reference_type text,
  reference_id uuid,
  note text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists products_org_name_idx on public.products(organization_id,name);
create index if not exists invoices_org_date_idx on public.invoices(organization_id,invoice_date desc);
create index if not exists stock_movements_org_product_idx on public.stock_movements(organization_id,product_id,created_at desc);

create or replace function public.is_org_member(target_org uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.memberships m where m.organization_id=target_org and m.user_id=auth.uid()) $$;

create or replace function public.is_org_owner(target_org uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.memberships m where m.organization_id=target_org and m.user_id=auth.uid() and m.role='owner') $$;

alter table public.organizations enable row level security;
alter table public.memberships enable row level security;
alter table public.products enable row level security;
alter table public.customers enable row level security;
alter table public.suppliers enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.stock_movements enable row level security;

create policy "members can read their organizations" on public.organizations for select using (public.is_org_member(id));
create policy "owners can update their organizations" on public.organizations for update using (public.is_org_owner(id)) with check (public.is_org_owner(id));
create policy "members can read memberships" on public.memberships for select using (public.is_org_member(organization_id));
create policy "owners manage memberships" on public.memberships for all using (public.is_org_owner(organization_id)) with check (public.is_org_owner(organization_id));

create policy "members read products" on public.products for select using (public.is_org_member(organization_id));
create policy "members write products" on public.products for insert with check (public.is_org_member(organization_id));
create policy "members update products" on public.products for update using (public.is_org_member(organization_id)) with check (public.is_org_member(organization_id));
create policy "owners delete products" on public.products for delete using (public.is_org_owner(organization_id));

create policy "members read customers" on public.customers for select using (public.is_org_member(organization_id));
create policy "members manage customers" on public.customers for all using (public.is_org_member(organization_id)) with check (public.is_org_member(organization_id));
create policy "members read suppliers" on public.suppliers for select using (public.is_org_member(organization_id));
create policy "members manage suppliers" on public.suppliers for all using (public.is_org_member(organization_id)) with check (public.is_org_member(organization_id));

create policy "members read invoices" on public.invoices for select using (public.is_org_member(organization_id));
create policy "members create invoices" on public.invoices for insert with check (public.is_org_member(organization_id));
create policy "members update invoices" on public.invoices for update using (public.is_org_member(organization_id)) with check (public.is_org_member(organization_id));
create policy "owners delete invoices" on public.invoices for delete using (public.is_org_owner(organization_id));

create policy "members read invoice items" on public.invoice_items for select using (public.is_org_member(organization_id));
create policy "members manage invoice items" on public.invoice_items for all using (public.is_org_member(organization_id)) with check (public.is_org_member(organization_id));
create policy "members read stock movements" on public.stock_movements for select using (public.is_org_member(organization_id));
create policy "members add stock movements" on public.stock_movements for insert with check (public.is_org_member(organization_id));
-- Stock history is append-only: no update/delete policy is intentionally provided.

-- Bootstrap the first owner only after they have created their own Supabase Auth account.
-- Replace the two placeholders, then run this once in SQL Editor:
-- insert into public.organizations (name) values ('Rupanjali Diagnostic Enterprises') returning id;
-- insert into public.memberships (organization_id,user_id,role)
-- values ('PASTE_ORGANIZATION_UUID','PASTE_AUTH_USER_UUID','owner');
