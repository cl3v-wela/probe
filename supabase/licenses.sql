-- Probe license keys.
--
-- Run this once in the Supabase SQL editor (Dashboard → SQL Editor → New
-- query → paste → Run). It is safe to run again; everything is idempotent.
--
-- The app only ever holds the anon key. The tables are locked down with RLS
-- and no policies, so the anon role cannot read or write them; all access
-- goes through the three SECURITY DEFINER functions below, which PostgREST
-- exposes as POST /rest/v1/rpc/<name>.
--
-- The app sends the key; the function hashes it and looks up the hash. The
-- key is also kept in clear in `key` so you can copy it from the Table Editor
-- and hand it out; only your dashboard login can see that column.
-- Issue keys with `node scripts/issue-license.mjs`.

create extension if not exists pgcrypto;

create table if not exists public.licenses (
  id          uuid primary key default gen_random_uuid(),
  key         text unique,                  -- the key itself, to copy and share
  key_hash    text not null unique,
  key_hint    text not null,                -- last group of the key
  status      text not null default 'active'
              check (status in ('active', 'revoked')),
  max_devices int  not null default 1 check (max_devices >= 1),
  expires_at  timestamptz,                  -- null = perpetual
  note        text,                         -- who it was issued to
  created_at  timestamptz not null default now()
);

create table if not exists public.activations (
  id           uuid primary key default gen_random_uuid(),
  license_id   uuid not null references public.licenses (id) on delete cascade,
  device_id    text not null,
  device_name  text,
  app_version  text,
  activated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (license_id, device_id)
);

create index if not exists activations_license_idx on public.activations (license_id);

-- Upgrade path for tables created before the key was stored in clear.
alter table public.licenses add column if not exists key text unique;

alter table public.licenses    enable row level security;
alter table public.activations enable row level security;
-- No policies on purpose: nothing but the functions below touches these.
revoke all on public.licenses    from anon, authenticated;
revoke all on public.activations from anon, authenticated;

-- Canonical form of a key as typed by a user. Supabase keeps pgcrypto in the
-- `extensions` schema, hence the search_path.
create or replace function public.license_hash(key text)
returns text
language sql immutable
set search_path = public, extensions
as $$
  select encode(digest(upper(regexp_replace(key, '\s', '', 'g')), 'sha256'), 'hex');
$$;

-- Shared validation: null when the license row is usable, otherwise a
-- failure object. A row that was not found has a null id.
drop function if exists public.license_lookup(text);
create or replace function public.license_failure(lic public.licenses)
returns jsonb
language sql stable
as $$
  select case
    when lic.id is null then
      jsonb_build_object('ok', false, 'code', 'not_found')
    when lic.status <> 'active' then
      jsonb_build_object('ok', false, 'code', 'revoked')
    when lic.expires_at is not null and lic.expires_at < now() then
      jsonb_build_object('ok', false, 'code', 'expired', 'expiresAt', lic.expires_at)
    else null
  end;
$$;

create or replace function public.license_ok(lic public.licenses)
returns jsonb
language sql stable
as $$
  select jsonb_build_object(
    'ok', true,
    'keyHint', lic.key_hint,
    'expiresAt', lic.expires_at,
    'maxDevices', lic.max_devices,
    'checkedAt', now()
  );
$$;

-- Bind a device to a key. Re-activating the same device is a no-op refresh.
create or replace function public.license_activate(
  key text,
  device_id text,
  device_name text default null,
  app_version text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  lic public.licenses;
  failure jsonb;
  used int;
begin
  if license_activate.key is null or device_id is null or length(device_id) < 8 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  -- `key` is qualified because licenses also has a column of that name.
  select * into lic from public.licenses l
  where l.key_hash = public.license_hash(license_activate.key);
  failure := public.license_failure(lic);
  if failure is not null then return failure; end if;

  -- One activation at a time per license, so two devices racing cannot both
  -- squeeze under max_devices.
  perform pg_advisory_xact_lock(hashtext(lic.id::text));

  -- Same device again: just refresh the seat.
  update public.activations a
    set last_seen_at = now(),
        device_name  = coalesce(license_activate.device_name, a.device_name),
        app_version  = coalesce(license_activate.app_version, a.app_version)
  where a.license_id = lic.id and a.device_id = license_activate.device_id;
  if found then
    return public.license_ok(lic);
  end if;

  -- New device: is there a seat left?
  select count(*) into used from public.activations a where a.license_id = lic.id;
  if used >= lic.max_devices then
    return jsonb_build_object('ok', false, 'code', 'device_limit', 'maxDevices', lic.max_devices);
  end if;

  insert into public.activations (license_id, device_id, device_name, app_version)
  values (lic.id, license_activate.device_id, license_activate.device_name, license_activate.app_version);

  return public.license_ok(lic);
end;
$$;

-- Periodic re-check from an already activated device.
create or replace function public.license_check(
  key text,
  device_id text,
  app_version text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  lic public.licenses;
  failure jsonb;
begin
  if license_check.key is null or device_id is null then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  select * into lic from public.licenses l
  where l.key_hash = public.license_hash(license_check.key);
  failure := public.license_failure(lic);
  if failure is not null then return failure; end if;

  update public.activations a
    set last_seen_at = now(),
        app_version  = coalesce(license_check.app_version, a.app_version)
  where a.license_id = lic.id and a.device_id = license_check.device_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_activated');
  end if;

  return public.license_ok(lic);
end;
$$;

-- Free the seat so the key can be used on another device.
create or replace function public.license_deactivate(key text, device_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  lic public.licenses;
  failure jsonb;
begin
  select * into lic from public.licenses l
  where l.key_hash = public.license_hash(license_deactivate.key);
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  delete from public.activations a
  where a.license_id = lic.id and a.device_id = license_deactivate.device_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Only the three entry points are callable by the app; the helpers are not.
revoke all on function public.license_hash(text)                      from public, anon, authenticated;
revoke all on function public.license_failure(public.licenses)        from public, anon, authenticated;
revoke all on function public.license_ok(public.licenses)             from public, anon, authenticated;
revoke all on function public.license_activate(text, text, text, text) from public;
revoke all on function public.license_check(text, text, text)          from public;
revoke all on function public.license_deactivate(text, text)          from public;
grant execute on function public.license_activate(text, text, text, text) to anon, authenticated;
grant execute on function public.license_check(text, text, text)          to anon, authenticated;
grant execute on function public.license_deactivate(text, text)          to anon, authenticated;

-- Handy view for the dashboard: keys, whether each is free to hand out, and
-- who is using it. Table Editor → license_overview.
drop view if exists public.license_overview;
create view public.license_overview as
select
  coalesce(l.key, 'PROBE-····-····-····-' || l.key_hint) as key,
  case
    when l.status <> 'active' then 'revoked'
    when l.expires_at is not null and l.expires_at < now() then 'expired'
    when count(a.id) >= l.max_devices then 'in use'
    when count(a.id) > 0 then 'partly used'
    else 'available'
  end as availability,
  l.note,
  count(a.id) || '/' || l.max_devices as devices,
  string_agg(a.device_name, ', ' order by a.activated_at) as device_names,
  max(a.last_seen_at)    as last_seen_at,
  l.expires_at,
  l.created_at
from public.licenses l
left join public.activations a on a.license_id = l.id
group by l.id
order by l.created_at desc;

revoke all on public.license_overview from anon, authenticated;
