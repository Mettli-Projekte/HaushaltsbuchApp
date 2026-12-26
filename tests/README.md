# Browsertests

Testen die App aus dem Zweig gh-pages in Chromium (Playwright) mit nachgebautem Supabase
(`mock-supabase.js`): mehrere Geräte, Abgleich, verschlüsselte Daten, Update von der alten Version.

```bash
git show origin/gh-pages:index.html > /tmp/old-index.html   # vor der Änderung: alte Version sichern
node tests/run.js <Ordner mit gh-pages> /tmp/old-index.html /tmp/shots
```

Argumente: App-Ordner, optional die alte index.html (Versions- und Updatetest), optional ein Ordner für Screenshots (360 px hell/dunkel, 820 px).

Sicherheitstests (manipulierter Server, eingeschleuste Skripte, Einbettung, Abmelden):

```bash
node tests/csp.js <Ordner mit gh-pages>        # Prüfsumme nach Skriptänderungen erneuern
node tests/security.js <Ordner mit gh-pages>
```

Gemeinsamer Haushalt (zwei Personen, zweites Gerät, Fremde) und Datenbank-Skript (echtes, temporäres PostgreSQL):

```bash
node tests/household.js <Ordner mit gh-pages> [Ordner für Screenshots]
bash tests/sql.sh
```

Notwendig/Spaß (inkl. Update von der alten Version):

```bash
node tests/need.js <Ordner mit gh-pages> <alte index.html> [Ordner für Screenshots]
```
