# HaushaltsbuchApp

Ein einfaches, werbefreies Haushaltsbuch für Handy, Tablet und PC.

**Zur App: https://mettli-projekte.github.io/HaushaltsbuchApp/**

- Läuft im Browser und lässt sich als App installieren (Android: Chrome → „App installieren“, iPad: Safari → Teilen → „Zum Home-Bildschirm“, Windows: Chrome/Edge → „App installieren“).
- Alle Daten liegen auf dem Gerät und funktionieren offline.
- Funktionen: Ausgaben eintragen, Auswertung nach Monat und Jahr, Budget, Fixkosten, Vermögen (Tagesgeld & Co.) mit Diagrammen.
- Abgleich zwischen den Geräten über Supabase. Die Daten werden vorher auf dem Gerät mit AES-GCM verschlüsselt; der Schlüssel entsteht aus dem eigenen Verschlüsselungspasswort und verlässt das Gerät nie.

Im Code stehen nur die öffentliche Projekt-Adresse und der Publishable Key von Supabase. Der Zugriff ist über Anmeldung und Row Level Security geschützt, neue Registrierungen sind gesperrt.
