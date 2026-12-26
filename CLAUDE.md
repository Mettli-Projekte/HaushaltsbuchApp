# CLAUDE.md – Haushaltsbuch-App

## Projekt
Haushaltsbuch als installierbare Web-App (PWA) für Android-Handy, iPad und Windows-PC.
- Repo: Mettli-Projekte/HaushaltsbuchApp. Die App liegt im Zweig gh-pages
  (index.html, sw.js, manifest.webmanifest, icon.svg, icon-192.png, icon-512.png,
  README.md, .nojekyll). main enthält README, CLAUDE.md, supabase/haushalt.sql und tests/.
- Veröffentlicht über GitHub Pages aus gh-pages, Ordner /:
  https://mettli-projekte.github.io/HaushaltsbuchApp/
- Fast alles steckt in index.html (HTML, CSS, JS in einer Datei, keine Bibliotheken,
  keine CDNs). Abschnitte beginnen mit Kommentaren "/* ---------- … ---------- */".

## Funktionen
- Eintragen: Betrag, Kategorie, Zahlungsmittel, Datum, Notiz; bearbeiten/löschen.
- Auswertung (Umschalter Monat/Jahr): Einnahmen/Ausgaben/Saldo, dazu inkl. geplanter Fixkosten
  (fixedMonth().planned), Zeilen aufklappbar mit einzelnen Ausgaben (drop()), Kreditkartensumme (Zahlungsmittel mit "kredit"
  im Namen), nach Zahlungsmittel, Budgetbalken nach Gruppen und Kategorien,
  Karte "Fixkosten im Monat" (zwei Balken: bereits abgebucht vs. Monatssumme,
  aufklappbare Einzelposten).
- Kategorien: nur eine Liste (settings.expenseCategories). Vom Haushalt genutzte stehen zusätzlich in hh.set.categories,
  dort liegt der gültige Stand; pullCats() übernimmt ihn nach jedem Abgleich (Zuordnung Id, link, Name). Formulare
  arbeiten mit eigenen Ids, beim Speichern übersetzt toSharedCat(); shareCat() macht eine private Kategorie gemeinsam.
- Notwendig/Spaß/Sparen: Feld need ('need'|'fun'|'save') an Ausgabe, Fixkosten und Kategorie. Nur Abweichungen speichern:
  Ausgabe ohne need folgt der Kategorie, Kategorie ohne need ihrer Gruppe (Sparen) bzw. ihrem Namen (catNeed, FUN_NAME). Auswertung: needCard().
- Budget: Einnahmen pro Monat (neuer Monat übernimmt letzten), Fixkosten,
  Gruppen-Prozente (Fixkosten/Variabel/Sparen), manuelle Budgets pro Kategorie.
- Fixkosten mit Rhythmus daily/weekly/monthly/quarterly/halfyear/yearly, Feld anchor
  (YYYY-MM-DD), Monatsende-Kappung (31. → letzter Tag), done-Map je Termin, optional
  from (Rhythmusänderung gilt ab heute). Felder start/day/applied nur noch für alte
  Versionen mitgeführt. Gebuchte Termine: Eintrag-ID "fx-<fixId>-<YYYY-MM-DD>".
- Vermögen (Tab): Posten in settings.savingsAccounts (Standard id "tagesgeld", optional
  kind "depot" = Wert schwankt), direkt im Tab anlegen/bearbeiten; Buchungen
  db.savings {id, accountId, type in/out/interest/balance, amount, date, note, created};
  "balance" setzt den Stand absolut (Startwert/Abgleich). Diagramme (eigenes SVG): Kontostand,
  Ein-/Auszahlungen, Haushalt; Zeitraum/Einteilung/Konto, Einstellung lokal in hb.chart.
  Posten mit Buchungen sind löschbar, aber nur nach zwei Rückfragen (removeAccount).
- Gemeinsamer Haushalt: Umschalter „Nur ich / Gemeinsam“ (Formularfeld scope), Auswertung über
  src('own'|'shared'|'all'); „all“ = privat + eigener Anteil (Betrag schon umgerechnet, full = voller Betrag).
  Jeder gemeinsame Eintrag speichert seine Aufteilung (split) und den Zahler (by). Abrechnung: hhNet/hhTransfers.
- Einstellungen: Kategorien, Einnahmenarten, Zahlungsmittel, Standardwerte
  (settings.defaults: paymentId, categoryId, fixedFreq, fixedPaymentId,
  fixedCategoryId), Datensicherung (Datei/Kopieren, Import Datei/Text),
  Konto & Abgleich.

## Speicher, Abgleich, Verschlüsselung
- Lokal: localStorage hb.state (Daten im Klartext), hb.base, hb.sync, hb.session,
  hb.owner; Schlüssel als nicht exportierbare CryptoKeys in IndexedDB "haushaltsbuch".
- Supabase: Projekt https://ondctebdgckyhrvwwaxa.supabase.co, Publishable Key steht im
  Code (SB_KEY). Auth per E-Mail/Passwort über REST (/auth/v1), Registrierung gesperrt.
  Tabelle public.items (user_id uuid, id text, payload text, deleted bool,
  updated_at timestamptz, PK user_id+id), RLS nur eigene Zeilen, Trigger setzt
  updated_at serverseitig.
- Verschlüsselung: PBKDF2-SHA256 600.000 Runden aus Verschlüsselungspasswort + Salz →
  AES-256-GCM (Payload, AAD = Zeilen-ID) + HMAC-SHA256 (Zeilen-ID = "r" + 32 Hex).
  Zeile "meta" enthält Salz, Runden, verschlüsselten Prüfwert.
- Dokumente: settings, budget, inc_<YYYY-MM>, fix_<id>, e_<id>, sv_<id>, hh (Zugang zum Haushalt:
  id, key, name, joined; nie exportieren).
- Haushalt: Tabelle shared_items (household_id, id, payload …), Mitgliedschaft über RPCs hh_create/hh_invite/
  hh_join/hh_leave/hh_remove (supabase/haushalt.sql, idempotent). Eigener Zufallsschlüssel, per HKDF abgeleitet;
  steckt im Einladungscode (HB1.…), der Server sieht nur den Zutrittscode. Dokumente hset, mem_<uid>, e_, fix_, p_.
  Lokal hb.hhstate, hb.hhbase, hb.hhsync. Inhalte anderer Mitglieder immer durch normalizeShared() prüfen.
- syncLedger() gleicht beide Bereiche ab (PRIV, SHARED). Bei fix_-Dokumenten zählt done/applied nicht als eigene
  Änderung und wird vereinigt. Gemeinsame Fixkosten werden erst nach dem ersten Abgleich der Sitzung gebucht.
- Abgleich: holen ab lastPull minus 2 Minuten, lokal nicht hochgeladene Änderung
  gewinnt, sonst Server; hochladen per Upsert (merge-duplicates) in 200er-Blöcken.
  Erster Abgleich startet mit leerem lokalen Stand. Unterschiede in settings, die nur aus
  normalize() stammen, zählen nicht als lokale Änderung (sameAsBase).
- APP_VERSION = 8; settings.minApp schützt vor Abgleich mit veralteter Version.
- Service Worker: network-first, nur eigene Dateien. Bei jedem Release CACHE in sw.js
  hochzählen (aktuell haushaltsbuch-v14); Seite lädt bei neuem SW automatisch neu,
  aber nie während einer Eingabe.

## Sicherheit
- Content-Security-Policy im Kopf von index.html mit Prüfsumme des Skripts: nach JEDER Änderung am
  Skript `node tests/csp.js <gh-pages-Ordner>` ausführen, sonst startet die App nicht.
- Dem Server nicht vertrauen: Löschungen gelten nur aus dem verschlüsselten Inhalt (kein v), nicht aus
  der Spalte deleted; iter aus meta muss mindestens PBKDF2_ITER sein; ohne meta, aber mit Zeilen,
  kein neues Passwort festlegen; nicht entschlüsselbare Zeilen ignorieren und melden.
- App läuft nicht in fremden Frames. Abmelden nur für dieses Gerät (scope=local).

## Konventionen
- Oberfläche auf Deutsch, Beträge intern in Cent (Integer), Euro-Format de-DE.
- Handy zuerst (ab 360 px), helles und dunkles Design (Farb-Tokens, light-dark()
  mit @supports-Fallback), große Bedienelemente.
- Nutzerdaten nur per textContent ausgeben, keine alert/confirm/prompt
  (eigene Dialoge), keine externen Skripte.
- Datenformat-Änderungen immer rückwärtskompatibel mit automatischer Umstellung in
  normalize(); nichts darf dazu führen, dass alte Daten gelöscht werden.

## Arbeitsweise
- Vor jedem Push im echten Browser testen (Playwright mit nachgebautem Supabase,
  mehrere Geräte): tests/ auf main, siehe tests/README.md. Bei Formatänderungen auch den
  Test mit der alten index.html laufen lassen.
- Commits auf gh-pages, CACHE in sw.js hochzählen, kurz auf Deutsch erklären, was
  sich ändert und was der Nutzer tun muss.
- Nie nach Passwörtern, Secret Key oder Datenbank-Passwort fragen.
- Nutzer: arbeitet viel am Handy, möchte kurze, klare Antworten auf Deutsch.

## Offene Ideen
- Verschlüsselungspasswort ändern (Daten neu verschlüsseln).
- CSV-Export für Excel.
