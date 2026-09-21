-- Shared inspection recipes. Run after licenses.sql. Safe to run again.
--
-- There is no "Reload schema cache" button on Project Settings → General.
-- After this script, either wait ~1 minute or: Project Settings → General
-- → Restart project. To reload without a restart, SQL Editor:
--   NOTIFY pgrst, 'reload schema';

create table if not exists public.recipes (
  id          uuid primary key default gen_random_uuid(),
  license_id  uuid not null references public.licenses (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 80),
  note        text not null default '' check (char_length(note) <= 200),
  host        text not null check (char_length(host) between 1 and 200),
  script      text not null check (char_length(script) between 1 and 20000),
  author      text not null check (char_length(author) between 1 and 80),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists recipes_updated_idx on public.recipes (updated_at desc);
create index if not exists recipes_host_idx on public.recipes (host);

alter table public.recipes enable row level security;
revoke all on public.recipes from anon, authenticated;

do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'recipe_list',
        'recipe_browse',
        'recipe_publish',
        'recipe_unpublish',
        'recipe_license',
        'recipe_row'
      )
  loop
    execute 'drop function if exists ' || r.sig || ' cascade';
  end loop;
end $$;

create function public.recipe_license(license_key text)
returns public.licenses
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  lic public.licenses;
begin
  if recipe_license.license_key is null then
    return null;
  end if;
  select * into lic from public.licenses l
  where l.key_hash = public.license_hash(recipe_license.license_key);
  if public.license_failure(lic) is not null then
    return null;
  end if;
  return lic;
end;
$$;

create function public.recipe_row(r public.recipes, mine boolean)
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'id', r.id,
    'title', r.title,
    'note', r.note,
    'host', r.host,
    'script', r.script,
    'author', r.author,
    'mine', mine,
    'createdAt', r.created_at,
    'updatedAt', r.updated_at
  );
$$;

-- Browse uses a new name on purpose: leftover recipe_list overloads made
-- PostgREST report PGRST202 even while recipe_publish worked.
create function public.recipe_browse(license_key text, q text default '')
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  lic public.licenses;
  needle text;
  items jsonb;
  term text := coalesce(q, '');
begin
  lic := public.recipe_license(recipe_browse.license_key);
  if lic is null or lic.id is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  needle := '%' || replace(replace(term, '%', ''), '_', '') || '%';
  select coalesce(jsonb_agg(row_obj order by updated_at desc), '[]'::jsonb)
  into items
  from (
    select
      public.recipe_row(r, r.license_id = lic.id) as row_obj,
      r.updated_at
    from public.recipes r
    where term = ''
       or r.title ilike needle
       or r.host ilike needle
       or r.note ilike needle
    order by r.updated_at desc
    limit 40
  ) listed;
  return jsonb_build_object('ok', true, 'items', items);
end;
$$;

create function public.recipe_publish(
  license_key text,
  title text,
  note text,
  host text,
  script text,
  author text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  lic public.licenses;
  r public.recipes;
begin
  lic := public.recipe_license(recipe_publish.license_key);
  if lic is null or lic.id is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if title is null or length(btrim(title)) = 0
     or script is null or length(btrim(script)) = 0
     or host is null or length(btrim(host)) = 0
     or author is null or length(btrim(author)) = 0 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  insert into public.recipes (license_id, title, note, host, script, author)
  values (
    lic.id,
    left(btrim(title), 80),
    left(btrim(coalesce(note, '')), 200),
    left(btrim(host), 200),
    left(btrim(script), 20000),
    left(btrim(author), 80)
  )
  returning * into r;
  return jsonb_build_object('ok', true, 'item', public.recipe_row(r, true));
end;
$$;

create function public.recipe_unpublish(license_key text, recipe_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  lic public.licenses;
  rid uuid;
begin
  lic := public.recipe_license(recipe_unpublish.license_key);
  if lic is null or lic.id is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  begin
    rid := recipe_unpublish.recipe_id::uuid;
  exception
    when others then
      return jsonb_build_object('ok', false, 'code', 'invalid');
  end;
  delete from public.recipes r
  where r.id = rid and r.license_id = lic.id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.recipe_license(text) from public, anon, authenticated;
revoke all on function public.recipe_row(public.recipes, boolean) from public, anon, authenticated;
revoke all on function public.recipe_browse(text, text) from public;
revoke all on function public.recipe_publish(text, text, text, text, text, text) from public;
revoke all on function public.recipe_unpublish(text, text) from public;

grant execute on function public.recipe_browse(text, text) to anon, authenticated;
grant execute on function public.recipe_publish(text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.recipe_unpublish(text, text) to anon, authenticated;

notify pgrst, 'reload schema';
