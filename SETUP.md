# ToDo-Planer – Einrichtung und Bedienung

Stand: Version 1.0.0, 2026-11-24. Für Entwickler: [README.md](README.md), Regeln für den Betrieb in
[docs/OPERATIONS.md](docs/OPERATIONS.md).

## Überblick

| Teil | Wo | Wozu |
|---|---|---|
| **Server** | Google-Tabelle mit Apps Script in deinem Google-Konto | hält alle Daten und verteilt Änderungen |
| **Website** | dieser Laptop, Firefox, `http://localhost:4280` | Aufgaben am Rechner, Tastatur, Kopplung per QR-Code |
| **Android-App** | Pixel 8 und Galaxy Tab S8 | Aufgaben unterwegs, Erinnerungen, „Teilen an“ |

Jedes Gerät hat alle Daten auch selbst und funktioniert offline. Sobald es online ist, gleicht es
mit dem Server ab. Zugang zum Server gibt nur der **Sync-Schlüssel**.

Einmalige Einrichtung, in dieser Reihenfolge, zusammen etwa eine Stunde:

1. Server bereitstellen
2. Website starten und koppeln
3. Signaturschlüssel für Android erzeugen
4. Android-App bauen
5. App auf Pixel 8 und Tab S8 installieren und koppeln
6. Prüfliste durchgehen ([CHECKLIST.md](CHECKLIST.md))

---

## 1. Server bereitstellen

Folge **[server/EINRICHTUNG.md](server/EINRICHTUNG.md), Schritte 1 bis 5**. Danach hast du:

- den **Sync-Schlüssel**: gleich in den Passwortmanager, als Eintrag „ToDo-Planer Sync-Schlüssel“.
  Er wird nur einmal angezeigt.
- die **Server-Adresse** (endet auf `/exec`): mit in denselben Eintrag.

Zum Schluss einmal **ToDo-Planer → Jetzt aufräumen** in der Tabelle wählen. Es erscheint eine Meldung wie
„0 Zeilen entfernt. Aufgeräumt bis …“. Im Script-Editor unter **Trigger** steht dann genau ein
Eintrag `runDailyPurge`.

## 2. Website starten und koppeln

### Starten

1. Im Ordner `C:\ClaudeTesting\todo-planer` die Datei **`Website-starten.cmd`** doppelklicken.
2. Ein schwarzes Fenster baut die Website (beim ersten Mal etwas länger) und öffnet Firefox mit
   `http://localhost:4280`.
3. In Firefox ein **Lesezeichen** auf genau diese Adresse anlegen (oder den Tab anheften).

Das Fenster kannst du danach schließen. Die Website startet auch ohne laufenden Server aus dem
Lesezeichen. Das Startskript brauchst du nur noch für Updates.

> **Immer genau `http://localhost:4280`** verwenden, nicht `127.0.0.1` und keinen anderen Port.
> Unter einer anderen Adresse ist die App leer und nicht gekoppelt.

### Firefox einstellen

- **Daten nicht löschen lassen:** Löscht Firefox beim Beenden Cookies und Website-Daten
  (Einstellungen → Datenschutz & Sicherheit → „Cookies und Website-Daten beim Beenden von Firefox
  löschen“), dann unter **Ausnahmen verwalten** `http://localhost:4280` mit „Erlauben“ eintragen.
  Sonst ist die Website nach jedem Neustart entkoppelt.
- **Benachrichtigungen:** Beim ersten Anlegen einer Erinnerung fragt die Website. Auf „Erlauben“
  klicken. Erinnerungen kommen am Laptop nur, solange der Tab offen ist (angeheftet ist praktisch).

### Koppeln

1. Links unten **Einstellungen**.
2. Unter „Gerät koppeln“ **Server-Adresse** und **Sync-Schlüssel** aus dem Passwortmanager
   einfügen, **Koppeln**.
3. Der Status wechselt auf „Gekoppelt“, „Letzter Abgleich“ zeigt eine Uhrzeit.

**Nicht** auf „Demo-Daten einfügen“ klicken. Das legt Beispielaufgaben an, die auf alle Geräte
synchronisiert werden.

## 3. Signaturschlüssel für Android erzeugen

Android installiert Updates nur, wenn sie mit **demselben Schlüssel** signiert sind. Der Schlüssel
liegt außerhalb des Projekts und nur bei dir.

In PowerShell:

```powershell
New-Item -ItemType Directory -Force "$env:USERPROFILE\.todo-planer"
```

```powershell
& "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -keystore "$env:USERPROFILE\.todo-planer\release.jks" -storetype PKCS12 -keyalg RSA -keysize 3072 -validity 10000 -alias todo-planer -dname "CN=ToDo-Planer"
```

- keytool fragt zweimal nach einem **Passwort** (Eingabe unsichtbar). Wähle ein langes Passwort
  und speichere es im Passwortmanager als „ToDo-Planer Signaturschlüssel“.
- **Sichern:** die Datei `%USERPROFILE%\.todo-planer\release.jks` als Anhang in denselben
  Passwortmanager-Eintrag legen oder auf einen USB-Stick kopieren. Geht sie verloren, lässt sich
  die App nur noch durch Deinstallieren und Neu-Koppeln aktualisieren. Die Daten sind dann nicht
  verloren, sie liegen auf dem Server.
- Die Datei nie in den Projektordner legen, nie verschicken.

## 4. Android-App bauen

In PowerShell im Projektordner:

```powershell
powershell -NoProfile -File C:\ClaudeTesting\todo-planer\android\release.ps1
```

- Schlüsseldatei und Alias: einfach **Enter** (Vorgaben passen zu Schritt 3).
- Passwort der Schlüsseldatei eingeben. Beim Passwort des Schlüssels **Enter** (gleich).
- Der Bau dauert ein paar Minuten. Am Ende stehen Pfad, Version `1.0.0 (Build 10000)` und der
  **SHA-256 des Zertifikats**. Den Fingerabdruck in den Passwortmanager-Eintrag kopieren: Daran
  erkennst du später, dass eine APK von dir stammt.

Die APK liegt unter `C:\ClaudeTesting\todo-planer\android\app\build\outputs\apk\release\app-release.apk`.

## 5. App auf Pixel 8 und Tab S8

### APK aufs Gerät bringen

Ein Weg genügt:

- **Quick Share** (Windows → Android): Rechtsklick auf `app-release.apk` → Teilen → Quick Share → Gerät.
- **USB-Kabel:** Gerät verbinden, „Dateiübertragung“ wählen, APK in den Ordner `Download` kopieren.
- **Google Drive:** hochladen, am Gerät in der Drive-App öffnen.

### Installieren

1. Am Gerät die APK antippen (aus „Dateien“/„Eigene Dateien“, Drive oder der Quick-Share-Meldung).
2. Android fragt, ob diese Quelle **Apps installieren** darf → Einstellungen → erlauben → zurück.
3. **Installieren**. Warnt Play Protect vor einer unbekannten App: Sie ist von dir selbst gebaut.
   „Details“ → **Trotzdem installieren**. Lehne das Hochladen zur Prüfung ab, wenn gefragt.
4. Danach kannst du die Erlaubnis aus Schritt 2 wieder entziehen.

### Koppeln

1. Am Laptop in der Website: Einstellungen → **QR-Code zeigen**.
2. In der App: **Mehr → Einstellungen → QR-Code scannen**, QR-Code scannen.
3. Am Laptop **QR-Code ausblenden**. Er enthält den Schlüssel.

### Benachrichtigungen und Akku

- **Benachrichtigungen:** Beim ersten Anlegen einer Erinnerung fragt die App. **Zulassen**.
  Später: Einstellungen in der App → Benachrichtigungen → „Benachrichtigungen erlauben“.
- **Pixel 8:** Systemeinstellungen → Apps → ToDo-Planer → **App-Akkunutzung → Nicht eingeschränkt**.
- **Tab S8 (Samsung):** Einstellungen → **Akku → Hintergrundnutzungslimits → Nie im Standby
  befindliche Apps** → ToDo-Planer hinzufügen. Steht die App unter „Apps im Standby“ oder „Apps im
  Tiefschlaf“, dort entfernen. Ohne das kann Samsung Erinnerungen verzögern.

## 6. Prüfliste

Geh danach **[CHECKLIST.md](CHECKLIST.md)** durch und schreib zu jedem Punkt „ok“ oder was
passiert ist. Fehler beheben wir dann gesammelt.

---

## Bedienung kurz

| Was | Website | App |
|---|---|---|
| Aufgabe anlegen | „Aufgabe hinzufügen“ oder Taste `q` | Plus-Knopf |
| Ansichten | Seitenleiste: Eingang, Heute, Demnächst, Planer, Suche, Erledigt, Papierkorb | unten: Heute, Eingang, Planer, Mehr |
| Projekte, Labels, Filter | Seitenleiste, jeweils `+` | Mehr |
| Board statt Liste | Projekt → Umschalter „Liste / Board“ oben | Projekt → Symbol „Als Board zeigen“ oben |
| Einplanen | Planer: Aufgabe aus „Einplanen“ ins Raster ziehen oder „Einplanen …“ | Planer: lange drücken und ziehen oder antippen |
| Erinnerung | im Editor unter Erinnerungen | im Editor; Benachrichtigung mit „Erledigt“ und „Später (1 h)“ |
| Link aus dem Browser | – | in Chrome **Teilen → ToDo-Planer** |
| Befehle und Kürzel | `Strg+K` Befehlspalette, `?` Kürzel-Übersicht | – |
| Rückgängig | Leiste unten nach jeder Änderung | Leiste unten |
| Gelöschtes zurückholen | Papierkorb (30 Tage) | Mehr → Papierkorb |
| Erledigtes ansehen | Erledigt | Mehr → Erledigt |
| Daten sichern | Einstellungen → **Daten exportieren** (JSON, ohne Schlüssel) | – |

**Aufräumen:** Der Server entfernt Erledigtes und Gelöschtes nach einer Frist endgültig
(Einstellungen → Aufräumen, Vorgabe 6 Monate). Wer ältere Erledigte behalten will, stellt 24
Monate ein oder exportiert vorher.

## Aktualisieren

- **Website:** `Website-starten.cmd` doppelklicken. In offenen Tabs erscheint „Neue Version
  verfügbar“ → **Neu laden**. Ohne Klick gilt die neue Version beim nächsten Öffnen.
- **App:** Neue Versionen bauen wir zusammen (Version und Build-Nummer werden erhöht). Dann
  `release.ps1` wie in Schritt 4 und die APK wie in Schritt 5 installieren, **über** die alte App,
  ohne Deinstallieren. Daten und Kopplung bleiben.
- **Neue Felder** (z. B. „Sichtbar ab“ ab 1.1.0): Website und beide Geräte möglichst zusammen
  aktualisieren. Eine ältere Fassung behält das Feld zwar, zeigt solche Aufgaben aber sofort an.
- **Server:** nur wenn sich `server/` ändert, nach [server/EINRICHTUNG.md](server/EINRICHTUNG.md)
  „Später: Script aktualisieren“ (**Neue Version**, nicht „Neue Bereitstellung“).

## Sicherheit

- Server-Adresse und Sync-Schlüssel geben vollen Zugriff auf alle Aufgaben. Nur auf eigenen
  Geräten eingeben, nie per Chat oder Mail verschicken.
- Gerät verloren oder Verdacht: in der Tabelle **ToDo-Planer → Schlüssel neu erzeugen**, neuen
  Schlüssel in den Passwortmanager, alle Geräte neu koppeln. Die Daten bleiben.
- Der lokale Website-Server ist nur von diesem Laptop aus erreichbar.

## Wenn etwas nicht geht

| Problem | Lösung |
|---|---|
| `Website-starten.cmd`: „Port 4280 ist belegt“ | Läuft das Fenster schon? Sonst Laptop neu starten. Kein anderer Port. |
| „Port 4280 ist gesperrt“ | Windows hat den Port reserviert. Melden, dann suchen wir gemeinsam eine Lösung. |
| Website leer oder „Nicht gekoppelt“ | Adresse prüfen (genau `http://localhost:4280`); Firefox-Daten gelöscht → neu koppeln, die Daten kommen vom Server. |
| „Schlüssel falsch“ | Schlüssel aus dem Passwortmanager neu einfügen; wurde er neu erzeugt, alle Geräte neu koppeln. |
| „Server beschäftigt“ | wartet von selbst und versucht es erneut. |
| Erinnerung am Tab S8 kommt spät | Akku-Einstellungen aus Schritt 5 prüfen. |
| App lässt sich nicht über die alte installieren („Konflikt“) | anderer Signaturschlüssel. Richtige `release.jks` verwenden. |

Weitere Server-Meldungen: [server/EINRICHTUNG.md](server/EINRICHTUNG.md), „Fehlersuche“.
