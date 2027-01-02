-- Run this file in Supabase SQL Editor before deploying.
create extension if not exists pgcrypto;
create table if not exists public.gmai_invoices (
 id uuid primary key, email text not null, plan text not null check (plan in ('monthly','quarterly','semiannual','annual')),
 method text not null check (method in ('USDT_BEP20','USDT_TRC20','BNB','GRAM')),
 amount numeric(30,12) not null, usd_amount numeric(12,2) not null, receiver text not null, created_block bigint,
 status text not null default 'pending' check (status in ('pending','paid','expired','failed')),
 tx_hash text unique, chain_block text, license_code text unique, created_at timestamptz not null default now(),
 expires_at timestamptz not null, paid_at timestamptz
);
create table if not exists public.gmai_licenses (
 id uuid primary key default gen_random_uuid(), invoice_id uuid not null unique references public.gmai_invoices(id),
 email text not null, license_code text not null unique, plan text not null,
 starts_at timestamptz not null, expires_at timestamptz not null,
 status text not null default 'active' check(status in ('active','expired','revoked')),
 mt5_login text, broker_server text, bound_at timestamptz,
 created_at timestamptz not null default now()
);
create index if not exists gmai_invoices_status_expiry_idx on public.gmai_invoices(status,expires_at);
create index if not exists gmai_licenses_email_idx on public.gmai_licenses(email);
-- Keep these tables private. The service-role key is server-only and must never be exposed to the browser.
alter table public.gmai_invoices enable row level security;
alter table public.gmai_licenses enable row level security;

-- One-day trial support. Existing paid invoices remain unchanged.
alter table public.gmai_licenses alter column invoice_id drop not null;
create unique index if not exists gmai_one_trial_per_email on public.gmai_licenses (lower(email)) where plan = 'trial';

-- Explicit privileges for the server (service_role key). Idempotent: safe to re-run.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.gmai_invoices to service_role;
grant select, insert, update, delete on public.gmai_licenses to service_role;

-- Robot telemetry (written by the EA heartbeat). Safe to re-run.
alter table public.gmai_licenses add column if not exists last_seen timestamptz;
alter table public.gmai_licenses add column if not exists last_balance numeric(18,2);
alter table public.gmai_licenses add column if not exists last_equity numeric(18,2);
alter table public.gmai_licenses add column if not exists open_trades integer;
alter table public.gmai_licenses add column if not exists ea_version text;

-- Account-based access: the invoice keeps the MT5 account the client gave at checkout.
alter table public.gmai_invoices add column if not exists mt5_login text;
alter table public.gmai_invoices add column if not exists broker_server text;

-- One MT5 account = one device (device_id is bound by the robot on first use).
alter table public.gmai_licenses add column if not exists device_id text;
alter table public.gmai_licenses add column if not exists device_bound_at timestamptz;

-- Trial abuse control: remember the connection that started a trial.
alter table public.gmai_licenses add column if not exists trial_ip text;

-- Support: messages and who answers (robot or admin) for each conversation.
create table if not exists public.gmai_support_conversations (
  conversation_id text primary key,
  mode text not null default 'bot' check (mode in ('bot','human')),
  updated_at timestamptz not null default now()
);
create table if not exists public.gmai_support_messages (
  id bigint generated always as identity primary key,
  conversation_id text not null,
  role text not null check (role in ('user','bot','admin')),
  content text not null,
  created_at timestamptz not null default now()
);
create index if not exists gmai_support_messages_conv on public.gmai_support_messages(conversation_id, created_at);
alter table public.gmai_support_conversations enable row level security;
alter table public.gmai_support_messages enable row level security;
grant select, insert, update, delete on public.gmai_support_conversations to service_role;
grant select, insert, update, delete on public.gmai_support_messages to service_role;
grant usage, select on all sequences in schema public to service_role;
