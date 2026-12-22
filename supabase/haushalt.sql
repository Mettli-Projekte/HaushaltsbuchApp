-- Gemeinsamer Haushalt: einmal im Supabase-Dashboard unter „SQL Editor“ ausführen.
-- Kann gefahrlos mehrfach ausgeführt werden. Vorhandene Daten werden nicht verändert.
-- Der Server sieht nur, wer zu welchem Haushalt gehört. Inhalte sind auf den Geräten verschlüsselt.

begin;

-- 1. Private Daten zusätzlich absichern: Jeder kommt nur an seine eigenen Zeilen,
--    egal welche anderen Regeln es auf der Tabelle gibt („restrictive“ gilt immer zusätzlich).
alter table public.items enable row level security;
drop policy if exists hb_nur_eigene_zeilen on public.items;
create policy hb_nur_eigene_zeilen on public.items as restrictive
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- 2. Tabellen
create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  owner uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null unique references auth.users(id) on delete cascade,   -- höchstens ein Haushalt pro Person
  joined_at timestamptz not null default clock_timestamp(),
  primary key (household_id, user_id)
);
create table if not exists public.household_invites (
  token_hash text primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz
);
create table if not exists public.shared_items (
  household_id uuid not null references public.households(id) on delete cascade,
  id text not null check (length(id) <= 80),
  payload text not null check (length(payload) <= 1000000),
  deleted boolean not null default false,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (household_id, id)
);
create index if not exists shared_items_updated on public.shared_items (household_id, updated_at);

create or replace function public.hb_touch() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := clock_timestamp(); return new; end $$;
drop trigger if exists hb_touch on public.shared_items;
create trigger hb_touch before insert or update on public.shared_items for each row execute function public.hb_touch();

-- 3. Wer ist Mitglied?
create or replace function public.hh_is_member(h uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.household_members m where m.household_id = h and m.user_id = (select auth.uid()))
$$;

-- 4. Zugriffsregeln
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invites enable row level security;   -- bewusst ohne Regel: nur über Funktionen erreichbar
alter table public.shared_items enable row level security;

drop policy if exists hh_lesen on public.households;
create policy hh_lesen on public.households for select to authenticated using (public.hh_is_member(id));
drop policy if exists hhm_lesen on public.household_members;
create policy hhm_lesen on public.household_members for select to authenticated using (public.hh_is_member(household_id));
drop policy if exists si_lesen on public.shared_items;
create policy si_lesen on public.shared_items for select to authenticated using (public.hh_is_member(household_id));
drop policy if exists si_anlegen on public.shared_items;
create policy si_anlegen on public.shared_items for insert to authenticated with check (public.hh_is_member(household_id));
drop policy if exists si_aendern on public.shared_items;
create policy si_aendern on public.shared_items for update to authenticated
  using (public.hh_is_member(household_id)) with check (public.hh_is_member(household_id));

revoke all on public.households, public.household_members, public.household_invites, public.shared_items from public, anon, authenticated;
grant select on public.households, public.household_members to authenticated;
grant select, insert, update on public.shared_items to authenticated;

-- 5. Funktionen für die App
create or replace function public.hh_create() returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); h uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from public.household_members where user_id = me) then raise exception 'already_member'; end if;
  insert into public.households (owner) values (me) returning id into h;
  insert into public.household_members (household_id, user_id) values (h, me);
  return h;
end $$;

-- Einladung: gespeichert wird nur die Prüfsumme des Codes, gültig 24 Stunden, einmal verwendbar
create or replace function public.hh_invite(p_hash text) returns void
language plpgsql security definer set search_path = '' as $$
declare h uuid;
begin
  select id into h from public.households where owner = auth.uid();
  if h is null then raise exception 'not_owner'; end if;
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'bad_hash'; end if;
  delete from public.household_invites where household_id = h;   -- immer nur eine offene Einladung
  insert into public.household_invites (token_hash, household_id, expires_at) values (p_hash, h, now() + interval '24 hours');
end $$;

create or replace function public.hh_join(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); h uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from public.household_members where user_id = me) then raise exception 'already_member'; end if;
  update public.household_invites set used_at = now()
    where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') and used_at is null and expires_at > now()
    returning household_id into h;
  if h is null then raise exception 'invalid_invite'; end if;
  insert into public.household_members (household_id, user_id) values (h, me);
  return h;
end $$;

-- Verlassen: geht der Besitzer, übernimmt das dienstälteste Mitglied; geht der Letzte, wird der Haushalt gelöscht
create or replace function public.hh_leave() returns void
language plpgsql security definer set search_path = '' as $$
declare h uuid; nxt uuid;
begin
  select household_id into h from public.household_members where user_id = auth.uid();
  if h is null then return; end if;
  perform 1 from public.households where id = h for update;
  delete from public.household_members where household_id = h and user_id = auth.uid();
  select user_id into nxt from public.household_members where household_id = h order by joined_at, user_id limit 1;
  if nxt is null then
    delete from public.households where id = h;
  else
    update public.households set owner = nxt where id = h and (owner is null or owner = auth.uid());
  end if;
end $$;

create or replace function public.hh_remove(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare h uuid;
begin
  select id into h from public.households where owner = auth.uid();
  if h is null then raise exception 'not_owner'; end if;
  if p_user = auth.uid() then raise exception 'use_leave'; end if;
  delete from public.household_members where household_id = h and user_id = p_user;
  delete from public.household_invites where household_id = h;
end $$;

revoke all on function public.hh_is_member(uuid), public.hh_create(), public.hh_invite(text), public.hh_join(text), public.hh_leave(), public.hh_remove(uuid), public.hb_touch() from public, anon;
grant execute on function public.hh_is_member(uuid), public.hh_create(), public.hh_invite(text), public.hh_join(text), public.hh_leave(), public.hh_remove(uuid) to authenticated;

commit;

notify pgrst, 'reload schema';

-- Ergebnis: In jeder Zeile muss „ok“ stehen.
select t as tabelle,
  case when c.relrowsecurity
        and not has_table_privilege('anon', c.oid, 'select')
        and (t <> 'items' or exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = 'items' and p.permissive = 'RESTRICTIVE'))
       then 'ok' else 'PRÜFEN' end as ergebnis
from unnest(array['items', 'households', 'household_members', 'household_invites', 'shared_items']) as t
join pg_class c on c.oid = ('public.' || t)::regclass;
