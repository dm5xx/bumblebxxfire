<p align="center"><img src="ui/logo.svg" alt="BumbleBXXFire, Fire as Hell" width="420"></p>

**Ein Druck, ein Befehl.** BumbleBXXFire macht aus jedem Keypad, Drehknopf oder MIDI-Pad Tasten für deine Station:
Antenne umschalten, Box sperren, einen Ablauf in SSA² starten, das DX-Cluster öffnen. Für Windows, auf Deutsch und Englisch. [English version](README.md)

> **Nur Software.** Ein Windows-Programm für ein Keypad aus dem Handel. Um Relais zu schalten, brauchst du eine Box: bei [DM5XX zum Selbstkostenpreis](https://remoteswitch.hamradioland.de/de/contact.html) oder einen Controller von [qro.cz](https://www.qro.cz).

![Zwölf Tasten mit Namen und Farben, darunter die letzten Befehle](docs/media/de/use.png)

## Was du damit machst

- **Antenne wechseln, ohne ein Fenster zu suchen.** Taste 1 ist der Beam, Taste 2 der Dipol. Das geht auch, wenn dein Logbuch vorn liegt und das Fenster von BumbleBXXFire zu ist.
- **Ein Pad für Alltag und Contest.** Ein Profil enthält alle Befehle. Eine Taste stellt das ganze Pad um.
- **Gefährliches braucht zwei Drücke.** „PA an“ feuert erst, wenn du kurz wartest und innerhalb von 3 Sekunden noch einmal drückst. Ein Doppelklick löst nichts aus.
- **Eine Taste, die nicht geht, meldet sich.** Rot im Fenster, und als Windows-Meldung, wenn ein anderes Programm vorn liegt.
- **Drehen statt drücken.** Jeder Drehknopf hat drei Befehle: links, drücken, rechts.

> ### ⚠ Wichtig: Erst das Pad einrichten
>
> **Was eine Taste sendet, bestimmt das Pad. BumbleBXXFire hört nur darauf.** Die meisten Keypads musst du deshalb einmal einrichten, bevor du sie anlernst:
>
> 1. **In der Software des Pad-Herstellers:** Gib jeder Taste etwas anderes, am besten **F13 bis F24**. Kein F13 da, oder mehr als 12 Tasten? Nimm Strg+Umschalt+Alt mit einem Buchstaben.
> 2. **In BumbleBXXFire:** Lern die Tasten an. Das Programm merkt sich, was jede sendet und von welchem Pad. Dieselbe Taste auf deiner normalen Tastatur löst nichts aus.
>
> Für Windows ist ein Keypad eine Tastatur. Sendet eine Taste „A“, läuft dein Befehl, **und** das „A“ landet im Programm im Vordergrund, zum
> Beispiel in deinem Logbuch. Verhindern kann BumbleBXXFire das nicht, aber es warnt dich beim Anlernen. Hast du das Pad später umgestellt? Dann lern die Tasten neu an.
> MIDI-Pads wie das Novation Launchpad brauchen das alles nicht, ein Stream Dock nur, wenn nichts ankommt.

## In drei Schritten

| 1. Taste drücken | 2. Bild aussuchen | 3. Tasten nachdrücken |
|---|---|---|
| ![](docs/media/de/press.png) | ![](docs/media/de/picture.png) | ![](docs/media/de/learn.png) |
| Das Programm merkt, welches Pad es ist. | Nimm das, das wie deins aussieht. Keins passt? Bau dir eins. | Eine Taste nach der anderen leuchtet. Drück dieselbe am Pad. |

Dann klickst du eine Taste an und wählst, was sie tun soll:

![Karten: Antenne schalten, Button in SSA² drücken, Webseite öffnen, Profil wechseln, Adresse aufrufen](docs/media/de/what.png)

**Laden, kurze Filme, und eine KI, die dir die Tasten belegt:** [dm5xx.hamradioland.de/start](https://dm5xx.hamradioland.de/start/?lang=de#bumblebxxfire)

## Welche Pads

BumbleBXXFire muss ein Pad nicht kennen. Es merkt sich, was jede Taste sendet. Ein eigenes Bild haben:

| Pad | Das Pad selbst einrichten |
|---|---|
| 3 Tasten + 1 Drehknopf, 16 Tasten + 3 Drehknöpfe („MINI KEYBOARD“) | [SikaiCase: Programm und Anleitungen, auch auf Deutsch](https://sikaicase.com/blogs/support/setting-for-software), mit USB-Kabel. Drei Ebenen: Bleib auf der angelernten. |
| 8 Tasten + 3,5"-Display ([EezBotFun](https://github.com/eezbotfun/8-key-macropad)) | [Programm des Herstellers](https://www.eezbotfun.com/en/config-app): für jede Taste „HID mode“ einschalten |
| Mirabox Stream Dock N3, Ajazz AKP03 und Verwandte | [Programm des Herstellers](https://mirabox.net/pages/download) |
| SayoDevice O3C | [sayodevice.com](https://sayodevice.com): Einstellungen und Firmware |
| Novation Launchpad Mini MK1, MK2, MK3 | Nichts zu tun. Die Tasten sind bekannt, die Lichter zeigen deine Farben (alle Farben beim MK3; Rot, Orange, Gelb und Grün bei MK1 und MK2). |
| 12, 16 oder 24 Tasten, jedes andere Keypad, MIDI-Pad oder MIDI-Regler | Programm des Verkäufers, falls die Tasten etwas anderes senden sollen |

Auf die Displays von Pads mit Bildschirm schreibt das Programm nichts. Ihre Tasten gehen wie alle anderen.

## Gut zu wissen

- **Benutzen / Einrichten:** Unter „Benutzen“ feuert jeder Druck. Unter „Einrichten“ wählt ein Druck nur die Taste aus.
- **Ein Druck ist ein Aufruf.** Er wird nie von selbst wiederholt, also schaltet nichts doppelt. Kommt nach 5 Sekunden keine Antwort, wird die Taste rot, und der Grund steht unter „Letzte Befehle“.
- **Tasten sperren:** Ein Klick schaltet das ganze Pad stumm, zum Beispiel zum Putzen.
- **Fenster zu, Tasten gehen weiter** (Symbol neben der Uhr). In den Einstellungen kannst du das abschalten.
- **Rückgängig** nimmt jede Änderung zurück. Alles lässt sich in eine Datei speichern und wieder laden. Darin stehen die Adressen so, wie du sie eingegeben hast, auch Zugangsdaten.
- Gelesen werden nur die Pads in deiner Liste. Nichts Getipptes wird gespeichert.

### Adressen

`http://` und `https://`, GET oder POST, still aufgerufen oder im Browser geöffnet. Zugangsdaten können in der Adresse
stehen (`http://name:passwort@...`). Platzhalter in Adresse und Text:

`{key}` `{label}` `{device}` `{profile}` `{time}` `{count}`, bei MIDI-Reglern auch `{value}` (0 bis 127) und `{percent}`.

Für [caesar](https://www.remoteswitch.de)-Boxen und SSA² wählst du nur Ausgang oder Button, die Adresse entsteht von selbst.

## Installieren

Windows 10 oder 11, 64 Bit. [`BumbleBXXFire-Setup-<Version>.exe`](https://dm5xx.hamradioland.de/start/?lang=de#bumblebxxfire) installiert für deinen Benutzer, ohne Administratorrechte.
Das Programm ist nicht signiert, darum fragt Windows einmal nach: „Weitere Informationen“, „Trotzdem ausführen“.

Einstellungen der Version 0.1 werden übernommen. Die Befehle bleiben; Keypads lernst du einmal neu an, weil die Tasten jetzt anders gelesen werden.

Ein Projekt von DM5XX. MIT. Aufbau und Befehle für Entwickler stehen in der [englischen Fassung](README.md#for-developers).
