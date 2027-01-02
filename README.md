<p align="center"><img src="ui/logo.svg" alt="BumbleBXXFire, Fire as Hell" width="420"></p>

**One press, one command.** BumbleBXXFire turns any keypad, knob or MIDI pad into buttons for your station: switch an
antenna, lock the box, start a chain in SSA², open the DX cluster. Windows, German and English. [Deutsche Fassung](README.de.md)

> **Software only.** A Windows program for a keypad from any shop. To switch relays you need a box: from [DM5XX at cost price](https://remoteswitch.hamradioland.de/en/contact.html), or a controller from [qro.cz](https://www.qro.cz).

![Twelve keys with names and colours, below them the last commands](docs/media/en/use.png)

## What you can do with it

- **Change the antenna without looking for a window.** Key 1 is the beam, key 2 the dipole. It works while your logger is in front and the window of BumbleBXXFire is closed.
- **One pad for everyday use and contest.** A profile holds all commands. One key changes the whole pad.
- **Dangerous things need two presses.** "PA on" only fires when you wait a moment and press again within 3 seconds. A double click does nothing.
- **A key that does not work tells you.** Red in the window, and a message of Windows while another program is in front.
- **Turn instead of press.** Each knob has three commands: left, press, right.

> ### ⚠ Important: set up the pad first
>
> **The pad decides what its keys send. BumbleBXXFire only listens to that.** So most keypads have to be set up once before you teach them:
>
> 1. **In the program of the pad's maker:** give every key something different, best **F13 to F24**. No F13 there, or more than 12 keys? Take Ctrl+Shift+Alt with a letter.
> 2. **In BumbleBXXFire:** teach the keys. It remembers what each one sends, and from which pad. The same key on your normal keyboard fires nothing.
>
> For Windows a keypad is a keyboard. If a key sends "A", your command runs, **and** the "A" lands in the program in front, for example your
> logger. BumbleBXXFire cannot prevent that, but it warns you while you teach the keys. Did you change the pad later? Teach its keys again.
> MIDI pads like the Novation Launchpad need none of this, a Stream Dock only when nothing arrives.

## In three steps

| 1. Press a key | 2. Choose the picture | 3. Press the keys |
|---|---|---|
| ![](docs/media/en/press.png) | ![](docs/media/en/picture.png) | ![](docs/media/en/learn.png) |
| The program sees which pad it is. | Take the one that looks like yours. None fits? Build your own. | One key after the other lights up. Press the same one on the pad. |

Then click a key and choose what it should do:

![Cards: switch an antenna, press a button in SSA², open a web page, change the profile, call an address](docs/media/en/what.png)

**Download, short films, and an AI that fills your keys for you:** [dm5xx.hamradioland.de/start](https://dm5xx.hamradioland.de/start/#bumblebxxfire)

## Which pads

BumbleBXXFire does not need to know a pad. It remembers what each key sends. These have a picture of their own:

| Pad | Set up the pad itself |
|---|---|
| 3 keys + 1 knob, 16 keys + 3 knobs ("MINI KEYBOARD") | [SikaiCase: program and manuals](https://sikaicase.com/blogs/support/setting-for-software), by USB cable. Three layers: stay on the one you taught. |
| 8 keys + 3.5" display ([EezBotFun](https://github.com/eezbotfun/8-key-macropad)) | [Program of the maker](https://www.eezbotfun.com/en/config-app): switch on "HID mode" for each key |
| Mirabox Stream Dock N3, Ajazz AKP03 and relatives | [Program of the maker](https://mirabox.net/pages/download) |
| SayoDevice O3C | [sayodevice.com](https://sayodevice.com): settings and firmware |
| Novation Launchpad Mini MK1, MK2, MK3 | Nothing to do. Keys are known, lights show your colours (all colours on the MK3; red, orange, yellow and green on MK1 and MK2). |
| 12, 16 or 24 keys, any other keypad, MIDI pad or controller | Program of the seller, if the keys have to send something else |

The displays of pads with a screen are not written to. Their keys work like all others.

## Good to know

- **Use / Set up:** under "Use" every press fires. Under "Set up" a press only chooses the key.
- **One press is one call.** It is never repeated by itself, so nothing switches twice. No answer after 5 seconds: the key turns red and the reason is under "Last commands".
- **Lock the keys:** one click silences the whole pad, for example while you clean it.
- **Closing the window keeps the keys working** (icon beside the clock). You can switch that off in the settings.
- **Undo** takes back every change. Everything can be saved to one file and loaded again. The file contains the addresses as you typed them, also logins.
- Only the pads in your list are read. Nothing that is typed is stored.

### Addresses

`http://` and `https://`, GET or POST, called quietly or opened in the browser. A login can be part of the address
(`http://user:password@...`). Placeholders in address and text:

`{key}` `{label}` `{device}` `{profile}` `{time}` `{count}`, and for MIDI controllers `{value}` (0 to 127) and `{percent}`.

Ready-made for [caesar](https://www.remoteswitch.de) boxes and SSA²: you only choose output or button, the address is made for you.

## Install

Windows 10 or 11, 64 bit. [`BumbleBXXFire-Setup-<version>.exe`](https://dm5xx.hamradioland.de/start/#bumblebxxfire) installs for your user, without administrator rights. The
program is not signed, so Windows asks once: "More info", "Run anyway".

Settings of version 0.1 are taken over. Commands stay; keypads have to be taught once more, because keys are read in another way now.

## For developers

```
npm install
npm start
npm test         # unit tests with coverage gate, the real program with played-in pads, code index
npm run media    # pictures and films in German and English
npm run dist     # installer in dist/
```

Structure and decisions: [architecture](.claude/context/architecture.md). Commands and pitfalls: [workflows](.claude/context/workflows.md).

A project of DM5XX. MIT.
