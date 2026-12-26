# HaushaltsbuchApp

Ein einfaches, werbefreies Haushaltsbuch als Web-App für Android-Handy, iPad und Windows-PC.
Alle Geräte zeigen denselben Stand, die Daten werden vor dem Abgleich auf dem Gerät verschlüsselt.

**Zur App: https://mettli-projekte.github.io/HaushaltsbuchApp/**

Die App selbst liegt im Zweig `gh-pages` und wird von dort über GitHub Pages veröffentlicht.

## Funktionen

- **Eintragen:** Ausgaben mit Betrag, Kategorie, Zahlungsmittel, Datum und Notiz; bearbeiten und löschen.
- **Auswertung (Monat oder Jahr):**
  - Einnahmen, Ausgaben, Saldo – auch inklusive noch geplanter Fixkosten
  - Notwendig, Spaß oder Sparen: welcher Teil der Ausgaben verzichtbar wäre (Vorauswahl je Kategorie, pro Ausgabe änderbar)
  - Kreditkartensumme zum Abgleich mit der Abrechnung
  - Fixkosten im Monat bzw. Jahr: bereits abgebucht und gesamt, mit Vergleich zum Monatsdurchschnitt
  - nach Zahlungsmittel, Budget und Kategorie – jede Zeile aufklappbar mit allen einzelnen Ausgaben
  - Jahresübersicht mit allen zwölf Monaten
- **Budget:** Einnahmen pro Monat (ein neuer Monat übernimmt den letzten), Aufteilung nach Gruppen
  (Fixkosten / Variabel / Sparen) in Prozent, eigene Budgets pro Kategorie.
- **Fixkosten:** täglich bis jährlich; werden automatisch als Ausgabe gebucht.
- **Vermögen:** beliebige Posten wie Tagesgeld, Notgroschen oder Depot mit Einzahlungen, Auszahlungen, Zinsen und Kontostand
  (als Startwert oder zum Abgleich mit dem Kontoauszug). Diagramme für Kontostand, Ein- und Auszahlungen
  und Haushalt, Zeitraum und Einteilung (Monate, Quartale, Jahre) frei wählbar.
- **Gemeinsamer Haushalt (optional):** Ausgaben und Fixkosten mit anderen teilen, mit einstellbarer Aufteilung und
  Abrechnung, wer wem wie viel schuldet. Private Einträge, Einnahmen und Vermögen sieht nur man selbst.
- **Einstellungen:** Kategorien, Einnahmenarten, Zahlungsmittel, Konten, Standardwerte, Datensicherung.
- Helles und dunkles Design, funktioniert offline.

## Zwei Passwörter

| Passwort | Wofür | Wo festgelegt |
|---|---|---|
| Login-Passwort | Anmeldung mit der E-Mail-Adresse | in Supabase unter Authentication → Users |
| Verschlüsselungspasswort | verschlüsselt die Daten, bevor sie das Gerät verlassen | beim ersten Start der App |

Ohne das Verschlüsselungspasswort kann niemand die Daten lesen, auch Supabase nicht.
Es lässt sich **nicht zurücksetzen** – am besten in einem Passwort-Manager aufbewahren.

## Einrichtung

**Erstes Gerät:** die [App](https://mettli-projekte.github.io/HaushaltsbuchApp/) öffnen, anmelden, Verschlüsselungspasswort (mindestens 10 Zeichen,
anders als das Login-Passwort) zweimal eingeben. Warten, bis oben rechts „Synchronisiert ✓“ steht.

**Weitere Geräte:** anmelden und bei „Entsperren“ das Verschlüsselungspasswort eingeben (einmal pro Gerät).

Als App installieren:

- **Android (Chrome):** Menü ⋮ → „App installieren“ (oder „Zum Startbildschirm hinzufügen“).
- **iPad (Safari):** erst installieren, dann anmelden – die installierte App hat einen eigenen Speicher.
  Teilen-Symbol → „Zum Home-Bildschirm“ → „Hinzufügen“, danach über das neue Symbol starten.
- **Windows (Chrome oder Edge):** Installieren-Symbol in der Adressleiste, bzw. in Edge
  Menü … → „Apps“ → „Diese Website als App installieren“.

## Gemeinsamer Haushalt einrichten

1. Einmalig in Supabase unter **SQL Editor** den Inhalt von [`supabase/haushalt.sql`](supabase/haushalt.sql) einfügen und
   ausführen. In der Ergebnistabelle muss überall „ok“ stehen.
2. In Supabase unter **Authentication → Users → Add user** für jede weitere Person einen eigenen Login anlegen.
3. In der App: Einstellungen → „Haushalt gründen“ → „Person einladen“ und den Code persönlich weitergeben
   (gilt 24 Stunden, nur einmal; er enthält den Schlüssel zu den gemeinsamen Daten).
4. Die andere Person meldet sich mit ihrem Login an, legt ihr eigenes Verschlüsselungspasswort fest und wählt
   Einstellungen → „Einladung annehmen“.

Danach gibt es beim Eintragen und bei Fixkosten die Auswahl „Nur ich / Gemeinsam“ und in der Auswertung
„Meine / Gemeinsam / Alles“. Alle Mitglieder können gemeinsame Einträge ändern und löschen.
Wer den Haushalt verlässt, bekommt keine neuen Daten mehr; was die Person vorher gesehen hat, kann sie behalten haben.

## Abgleich

Der Abgleich läuft kurz nach jeder Änderung, beim Öffnen der App und jede Minute; von Hand unter
Einstellungen → „Jetzt synchronisieren“. Die Anzeige oben rechts zeigt den Stand:

| Anzeige | Bedeutung |
|---|---|
| Synchronisiert ✓ 19:48 | alles übertragen |
| 1 Änderung ausstehend | geht in wenigen Sekunden raus |
| Offline · 2 ausstehend | kein Internet, Änderungen sind auf dem Gerät gespeichert |
| Fehler beim Abgleich | der Hinweis unter der Kopfleiste nennt den Grund |
| Neue Version verfügbar | ein anderes Gerät nutzt eine neuere Version – bitte neu laden |

## Updates

Kommen automatisch: Die App lädt eine neue Version beim nächsten Öffnen mit Internet, nie mitten in einer Eingabe.
Hängt sie noch an der alten Version, die App ganz schließen und neu öffnen. Daten und Anmeldung bleiben erhalten.

## Sicherung

Regelmäßig unter Einstellungen „Als Datei sichern“. Die Datei enthält alle Daten **unverschlüsselt** –
nur an einem sicheren Ort ablegen. Wiederherstellen mit „Datei importieren“ oder „Text einfügen“.

„Abmelden“ entfernt die Daten vom Gerät, bei Supabase bleiben sie verschlüsselt erhalten.
Nur abmelden, wenn „Synchronisiert ✓“ angezeigt wird.

## Technik und Entwicklung

- Eine Datei `index.html` (HTML, CSS, JavaScript), keine Bibliotheken, keine externen Skripte;
  dazu Service Worker `sw.js` und Manifest.
- Speicher lokal im Browser; Abgleich über Supabase (Tabelle `items`, Row Level Security, Registrierung gesperrt).
  Jedes Dokument wird mit AES-256-GCM verschlüsselt, der Schlüssel entsteht per PBKDF2 aus dem
  Verschlüsselungspasswort und verlässt das Gerät nie. Auch die Zeilen-IDs sind nur Prüfsummen.
- Im Code stehen nur die öffentliche Projekt-Adresse und der Publishable Key von Supabase.
- Gemeinsame Daten liegen in eigenen Tabellen und sind mit einem eigenen Zufallsschlüssel verschlüsselt, der nur im
  Einladungscode steckt und nie unverschlüsselt an den Server geht.
- Zweige: `gh-pages` = App, `main` = README, Projektnotizen (`CLAUDE.md`), Datenbank-Skript (`supabase/`) und Tests (`tests/`).
- Bei jedem Release `CACHE` in `sw.js` hochzählen und die Prüfsumme erneuern: `node tests/csp.js <Ordner>`.
