# HaushaltsbuchApp
Eine Einfache Haushaltsbuchapp

Haushaltsbuch – Anleitung für alle Geräte
11. Dez. 2026
Überblick
Das Haushaltsbuch läuft auf Android-Handy, iPad und Windows-PC unter derselben Adresse: mettli2024.github.io/HaushaltsbuchApp. Alle Geräte zeigen denselben Stand.
Du brauchst zwei verschiedene Passwörter:
Passwort
Wofür
Wo festgelegt
Login-Passwort
Anmeldung mit deiner E-Mail-Adresse
in Supabase unter Authentication → Users
Verschlüsselungspasswort
verschlüsselt deine Daten, bevor sie das Gerät verlassen
beim ersten Start der App
Die Daten liegen auf jedem Gerät und verschlüsselt bei Supabase in Frankfurt. Ohne das Verschlüsselungspasswort kann sie niemand lesen, auch Supabase nicht. Es lässt sich nicht zurücksetzen: Bewahre es in einem Passwort-Manager auf.
Erste Einrichtung (nur auf dem ersten Gerät)
Diese Schritte sind nur einmal nötig. Alle weiteren Geräte übernehmen die Daten danach automatisch.
1.  Die Adresse der App im Browser öffnen.
2.  Mit E-Mail-Adresse und Login-Passwort anmelden.
3.  Bei „Verschlüsselungspasswort festlegen“ ein Passwort mit mindestens 10 Zeichen zweimal eingeben. Es muss sich vom Login-Passwort unterscheiden.
4.  Daten aus der Claude-Version übernehmen:
    1.  In der Claude-Version unter Einstellungen auf „Als Datei sichern“ tippen.
    2.  In der neuen App unter Einstellungen auf „Datei importieren“ tippen, die Datei wählen und mit „Ersetzen“ bestätigen.
5.  Warten, bis oben rechts „Synchronisiert ✓“ steht.
Android-Handy
1.  Chrome öffnen und die Adresse der App aufrufen.
2.  Mit E-Mail-Adresse und Login-Passwort anmelden.
3.  Bei „Entsperren“ das Verschlüsselungspasswort eingeben. Das ist pro Gerät nur einmal nötig.
4.  Oben rechts das Menü ⋮ öffnen, „App installieren“ wählen (bei manchen Geräten „Zum Startbildschirm hinzufügen“) und mit „Installieren“ bestätigen.
5.  Die App ab jetzt über das Symbol „Haushaltsbuch“ starten.
iPad
Auf dem iPad hat die installierte App einen eigenen Speicher, getrennt von Safari. Deshalb erst installieren und dann in der App anmelden.
1.  Safari öffnen und die Adresse der App aufrufen.
2.  Auf das Teilen-Symbol tippen (Quadrat mit Pfeil nach oben), dann auf „Zum Home-Bildschirm“.
3.  „Als Web-App öffnen“ eingeschaltet lassen und auf „Hinzufügen“ tippen.
4.  Die App über das neue Symbol „Haushaltsbuch“ auf dem Home-Bildschirm starten.
5.  Mit E-Mail-Adresse und Login-Passwort anmelden.
6.  Bei „Entsperren“ das Verschlüsselungspasswort eingeben.
Windows-PC
1.  Chrome oder Edge öffnen und die Adresse der App aufrufen.
2.  Mit E-Mail-Adresse und Login-Passwort anmelden.
3.  Bei „Entsperren“ das Verschlüsselungspasswort eingeben.
4.  Als App installieren:
    ◦ Chrome: rechts in der Adressleiste auf das Installieren-Symbol klicken. Fehlt es, im Menü ⋮ nach „Installieren“ suchen; je nach Version steht es unter „Streamen, speichern und teilen“.
    ◦ Edge: Menü … → „Apps“ → „Diese Website als App installieren“.
5.  Die App erscheint im Startmenü. Zum Anheften mit Rechtsklick auf das Symbol in der Taskleiste „An Taskleiste anheften“ wählen.
Tägliche Nutzung
Nach dem Einkauf unter „Eintragen“ Betrag, Kategorie und Zahlungsmittel wählen und auf „Speichern“ tippen. Fixkosten legst du einmal unter „Budget“ an, danach kommen sie jeden Monat automatisch dazu.
Die Anzeige oben rechts zeigt, ob alles übertragen ist:
Anzeige
Bedeutung
Synchronisiert ✓ 19:48
Alles ist übertragen, zuletzt um 19:48 Uhr.
1 Änderung ausstehend
Die Änderung geht in wenigen Sekunden raus.
Synchronisiere …
Der Abgleich läuft gerade.
Offline · 2 ausstehend
Kein Internet. Die Änderungen sind auf dem Gerät gespeichert und werden später übertragen.
Fehler beim Abgleich
Der Hinweis unter der Kopfleiste nennt den Grund. Deine Daten bleiben auf dem Gerät.
Der Abgleich läuft kurz nach jeder Änderung, beim Öffnen der App und jede Minute. Von Hand startest du ihn unter Einstellungen mit „Jetzt synchronisieren“. Ändern zwei Geräte gleichzeitig denselben Eintrag, gilt die zuletzt gespeicherte Änderung.
Updates
Updates kommen automatisch, du musst nichts tun. Eine neue Version ist ein bis zwei Minuten nach der Veröffentlichung auf GitHub online. Die App lädt sie beim nächsten Öffnen mit Internet.
Zeigt die App noch die alte Version, schließe sie ganz und öffne sie neu. Auf dem iPad heißt das: in der App-Übersicht nach oben wegwischen. Daten, Anmeldung und Verschlüsselungspasswort bleiben bei einem Update erhalten.
Sicherung und Hilfe bei Problemen
Einmal im Monat unter Einstellungen „Als Datei sichern“ wählen. Die Datei enthält alle Daten unverschlüsselt, lege sie also nur an einem sicheren Ort ab.
„Abmelden“ unter Einstellungen entfernt die Daten vom Gerät, bei Supabase bleiben sie erhalten. Melde dich nur ab, wenn oben „Synchronisiert ✓“ steht, sonst gehen noch nicht übertragene Änderungen verloren.
