#!/bin/bash
# Prüft supabase/haushalt.sql gegen ein echtes, frisch angelegtes PostgreSQL (inkl. Zugriffsversuchen Fremder).
# Aufruf: bash tests/sql.sh
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1); D=$(mktemp -d); chmod 755 "$D"; mkdir "$D/s"
RUN=(); [ "$(id -u)" = 0 ] && { chown -R postgres "$D"; RUN=(runuser -u postgres --); }
trap '"${RUN[@]}" "$BIN/pg_ctl" -D "$D/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$D"' EXIT
"${RUN[@]}" "$BIN/initdb" -D "$D/db" -A trust -U postgres >/dev/null
"${RUN[@]}" "$BIN/pg_ctl" -D "$D/db" -w -l "$D/s/log" -o "-c listen_addresses='' -k $D/s -c fsync=off" start >/dev/null
q() { psql -h "$D/s" -U postgres -v ON_ERROR_STOP=1 -qAt "$@"; }
F=0; is() { if [ "$2" = "$3" ]; then echo "  ✓ $1"; else echo "  ✗ $1 (erwartet: $3, bekommen: $2)"; F=1; fi; }
as() { q -c "set role authenticated" -c "select set_config('test.uid','$1',false)" -c "$2" 2>&1 | tail -n +2 | sed 's/^ERROR:  //' | head -1; }

# Nachbau der Supabase-Umgebung; items absichtlich mit zu großzügiger Regel
q <<'SQL'
create role anon; create role authenticated;
create schema auth; grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
insert into auth.users select ('00000000-0000-0000-0000-00000000000' || g)::uuid from generate_series(1, 4) g;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
create table public.items (user_id uuid, id text, payload text, deleted boolean default false, updated_at timestamptz default now(), primary key (user_id, id));
revoke all on public.items from anon;
create policy zu_offen on public.items for all to authenticated using (true) with check (true);
insert into public.items (user_id, id, payload) select id, 'x', 'geheim' from auth.users;
SQL
is "Skript läuft durch, alles ok" "$(q -f supabase/haushalt.sql | grep -c '|ok$')" 5
is "zweites Ausführen ändert nichts" "$(q -f supabase/haushalt.sql 2>/dev/null | grep -c '|ok$')" 5
A=00000000-0000-0000-0000-000000000001; B=${A%1}2; C=${A%1}3; E=${A%1}4
is "private Zeilen: nur eigene sichtbar, trotz offener Regel" "$(as $A 'select count(*) from public.items')" 1
is "private Zeilen: fremde nicht änderbar" "$(as $A "with u as (update public.items set payload='x' where user_id='$B' returning 1) select count(*) from u")" 0
H=$(as $A 'select public.hh_create()')
is "Haushalt angelegt" "${#H}" 36
is "zweiter Haushalt nicht möglich" "$(as $A 'select public.hh_create()')" "already_member"
as $A "insert into public.shared_items (household_id,id,payload) values ('$H','r1','c')" >/dev/null
is "Mitglied sieht Gemeinsames" "$(as $A 'select count(*) from public.shared_items')" 1
is "Fremder sieht nichts Gemeinsames" "$(as $B 'select count(*) from public.shared_items')" 0
is "Fremder sieht keine Mitglieder" "$(as $B 'select count(*) from public.household_members')" 0
is "Fremder kann nicht schreiben" "$(as $B "insert into public.shared_items (household_id,id,payload) values ('$H','r2','c')")" 'new row violates row-level security policy for table "shared_items"'
is "Fremder kann sich nicht selbst eintragen" "$(as $B "insert into public.household_members values ('$H','$B')")" "permission denied for table household_members"
is "Einladungen sind nicht lesbar" "$(as $A 'select count(*) from public.household_invites')" "permission denied for table household_invites"
is "Fremder kann nicht einladen" "$(as $B "select public.hh_invite(repeat('a',64))")" "not_owner"
HASH=$(printf %s tok1 | sha256sum | cut -d' ' -f1)
as $A "select public.hh_invite('$HASH')" >/dev/null
is "falscher Code" "$(as $B "select public.hh_join('tok2')")" "invalid_invite"
is "richtiger Code" "$(as $B "select public.hh_join('tok1')")" "$H"
is "Code nur einmal gültig" "$(as $C "select public.hh_join('tok1')")" "invalid_invite"
is "neues Mitglied sieht Gemeinsames" "$(as $B 'select count(*) from public.shared_items')" 1
is "aber keine privaten Zeilen anderer" "$(as $B 'select count(*) from public.items')" 1
as $A "select public.hh_invite('$HASH')" >/dev/null; q -c "update public.household_invites set expires_at = now() - interval '1 second'"
is "abgelaufener Code" "$(as $C "select public.hh_join('tok1')")" "invalid_invite"
is "Mitglied ohne Besitz kann niemanden entfernen" "$(as $B "select public.hh_remove('$A')")" "not_owner"
is "Upsert wie in der App" "$(as $B "with u as (insert into public.shared_items (household_id,id,payload) values ('$H','r1','neu') on conflict (household_id,id) do update set payload=excluded.payload returning payload) select payload from u")" neu
as $A "select public.hh_remove('$B')" >/dev/null
is "Entfernter sieht sofort nichts mehr" "$(as $B 'select count(*) from public.shared_items')" 0
as $A "select public.hh_invite('$HASH')" >/dev/null; as $B "select public.hh_join('tok1')" >/dev/null
as $A "select public.hh_leave()" >/dev/null
is "Besitz geht beim Verlassen über" "$(q -c 'select owner from public.households')" "$B"
as $B "select public.hh_leave()" >/dev/null
is "Letzter geht: Haushalt samt Daten gelöscht" "$(q -c 'select (select count(*) from public.households)+(select count(*) from public.shared_items)')" 0
is "private Zeilen unberührt" "$(q -c "select count(*) from public.items where payload='geheim'")" 4
is "ohne Anmeldung: keine Funktion aufrufbar" "$(q -c 'set role anon' -c 'select public.hh_create()' 2>&1 | sed 's/^ERROR:  //' | head -1)" "permission denied for function hh_create"
[ $F = 0 ] && echo "Alle Prüfungen bestanden" || { echo "FEHLER"; exit 1; }
