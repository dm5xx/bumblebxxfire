# BumbleBXXFire

Macro-Keypads (USB HID) als Startleiste: das Keypad wird visualisiert, jede Taste bekommt ein
**URL-Kommando**. Electron-App im Look der caesar-Suite (`docs/suite/index.html`).

```
npm install      # holt Electron
npm start        # App starten
npm test         # Host-Tests (Layouts, URL-Aktionen) – ohne Electron
```

## Bedienung

1. Keypad anstecken → **Verbinden** (WebHID; Electron erlaubt HID und wählt das Gerät).
2. Kachel anklicken → **Taste anlernen** → die physische Taste am Keypad drücken. Die App merkt sich
   den HID-Code (Tastatur-Usage oder Vendor-Report) für diese Kachel.
3. URL eintragen, Modus wählen, **Speichern** (macht der Test-Button mit).

| Modus | Wirkung |
|---|---|
| HTTP-Aufruf (still) | `GET`/`POST` auf die URL, 5 s Timeout, Antwort wird verworfen (z. B. `http://127.0.0.1:3000/api/…`, OBS, SSA2, Node-RED) |
| Im Browser öffnen | URL im Standardbrowser |

Platzhalter in URL und POST-Body: `{key}` (Kachel-Nummer), `{device}` (Layout-ID), `{time}` (ISO),
`{count}` (wie oft diese Kachel in dieser Sitzung gedrückt wurde).

Konfiguration: `config.json` im Electron-`userData`-Ordner (Pfad steht unten rechts in der App).

## Key-Profile (schnell wechseln)

Oben in der Leiste steht das **Profil-Auswahlfeld**: ein Klick wechselt sofort zwischen kompletten
Belegungen (Bindings, Labels, URLs, LED-/Push-Farben je Gerät) – die Launchpad-LEDs werden beim
Wechsel neu gesetzt.

| Knopf | Wirkung |
|---|---|
| `+ neu` | neues Profil als **Kopie** des aktuellen (Name per Dialog) |
| `✎` | Profil umbenennen |
| `🗑` | Profil löschen (das letzte bleibt) |
| `⇩ Datei` | Profil als JSON exportieren (`bumblebxxfire-<name>.json`) |
| `⇧ Datei` | Profil aus JSON importieren (Name wird bei Kollision zu `<name>-2`) |

Alle Profile liegen in einer `config.json` (Electron-`userData`); ein altes v1-Format
(`{devices: …}`) wird beim Start automatisch zum Profil „Standard" migriert.

## Listener (Mitschnitt)

Unten links läuft ein Mitschnitt: **jeder** HID-Report des verbundenen Pads (alle Kollektionen) und
jede MIDI-Nachricht erscheint als Zeile mit Uhrzeit, dekodiertem Code und Rohbytes. Der Knopf rechts
in der Zeile (`→ Kachel n`) bindet genau diesen Code an die gerade gewählte Kachel – der schnellste
Weg, ein unbekanntes Pad einzurichten: verbinden, Taste drücken, Zeile zuordnen. „Loslassen/leer
ausblenden" filtert die Release-Reports weg.

Chromium blendet Tastatur-Collections aus WebHID normalerweise aus; die App setzt dafür
`disable-hid-blocklist` (siehe `src/main.js`) – sonst bliebe der Mitschnitt bei Keypads stumm.

## Novation Launchpad Mini (MK1–MK3, MIDI)

Ein Launchpad ist **MIDI**, nicht HID: `MIDI verbinden` (WebMIDI, `navigator.requestMIDIAccess`)
öffnet Ein- und Ausgang, das 8×8-Raster + die 8 oberen Tasten werden als 72 Kacheln gezeigt.

- Taste = **Note-On** (Velocity > 0); der Code ist `m<kanal>:<note>` (CC-Tasten: `c<kanal>:<cc>`).
  Welche Note zu welcher Kachel gehört, wird wie bei den HID-Pads **gelernt** (MK1- und MK3-Belegung
  unterscheiden sich).
- **LEDs**: Note-On an das Gerät mit Velocity 0–127 (Launchpad-Farbpalette, 0 = aus);
  `LED-Farbe` und `Farbe beim Drücken` stehen im Editor, gelten für die ganze Auswahl
  (**Shift-Klick** = Gruppe) und werden beim Drücken/Klicken sofort gezeigt.
- Der MK3 braucht den *Programmer Mode* für freie Farben (der SysEx-Aufbau steht in `src/midi.js`
  als `mk3Rgb`, ist aber auf keiner Hardware geprüft).

## Warum „anlernen" statt fester Tastencodes

Alle gekauften Pads melden sich als **USB-HID**:

- Tastatur-Collection (Usage Page `0x01`, Usage `0x06`): Report = `[Modifier, 0, Usage…6]` – jedes
  Pad sendet pro Taste irgendeinen Usage-Code (werkseitig z. B. `F13`… oder `Strg+Alt+…`).
- Vendor-Collection (Usage Page `0xFF00`, `0xFF60` QMK/VIA, SayoDevice `0xFF00`/`0xFF11`/`0xFF12`):
  eigene Reports, z. B. SayoDevice 64-Byte-Pakete mit Report-ID `0x02`.
- Stream Dock (Mirabox N3) und die LCD-Pads: HID/WebUSB, Bild- und Tastenprotokoll herstellerspezifisch.

Deshalb ordnet die App **gelernte Codes** den Kacheln zu – das funktioniert bei jedem Pad, unabhängig
von Firmware und Werkseinstellung. Die Layouts in `src/layouts.js` beschreiben die neun Geräte
(12/16/24 Tasten, 3 Tasten + Knopf, 16 + 3 Knöpfe, 8 + 3,5″-LCD, Mirabox N3, SayoDevice O3C, 2,4G/BT-Tastatur)
und werden über VID/PID bzw. Produktname gewählt.

## Dateien

```
src/main.js       Electron-Hauptprozess: Fenster, WebHID-Berechtigung/Gerätewahl, Konfig-Datei, Aktionen
src/preload.js    contextBridge (bxxf.layout, loadConfig, saveConfig, runAction, …)
src/layouts.js    Geräte-Vorlagen (Raster, Knöpfe, LCD) + pick() nach VID/PID/Name
src/actions.js    URL-Kommando ausführen (http still / Browser), Platzhalter, URL-Prüfung
ui/index.html     Aufbau: Topbar, Pad-Raster, Kachel-Editor, Verlauf
ui/app.css        caesar-Palette (--bg #0f1012, --lime #32cd32, --orange #ffb347, --gold #d4af37)
ui/app.js         WebHID (navigator.hid), Report→Code, Anlernen, Bindung, Kacheln, Editor
test/             node test/layouts.test.js
```

## Offene Punkte

- **Bildschirm-Tasten** der LCD-Pads/des Stream Dock: Die App zeigt sie nur als Kacheln. Bilder auf
  die Gerätedisplays zu schicken braucht das jeweilige Protokoll (SayoDevice: Kommandos `0x20 Image`,
  `0x25 Display`; Mirabox: noch nicht dokumentiert) – dafür die Vendor-Reports in `codeFromReport`
  erweitern.
- **Modifier**: Bei Tastatur-Reports wird `mod:usage` gelernt; sendet ein Pad dieselbe Taste ohne
  Modifier, ist das ein anderer Code (dann neu anlernen).
- WebHID ist **exklusiv**: Andere Programme (Herstellersoftware) dürfen das Gerät nicht offen haben.
- Windows: Das Pad tippt zusätzlich in die aktive Anwendung (es ist eine Tastatur) – Tasten also
  entweder werkseitig auf freie Codes (`F13`–`F24`) legen oder die Herstellersoftware nutzen.
