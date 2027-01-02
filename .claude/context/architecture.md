# Architecture

```
pad --USB--> Windows Raw Input --> adapters/rawinput.js --\
                                                           core/hub.js --> core/engine.js --> core/actions.js --> HTTP / browser
MIDI pad --> Web MIDI in the page (ui/midi.js) --IPC------/      |               \--> core/leds.js --> page --> MIDI out
                                                                 +--> adapters/store.js (config.json)
                                                                 +--> snapshot / state events --> ui
```

- **Main process decides and fires.** The page draws and carries MIDI bytes; keys work while the window is hidden.
- **Hub** (`core/hub.js`): which pad is plugged in, all changes, undo, snapshot for the page. Everything from outside is
  injected (`save, run, midi, listen, discover, publish, now, wait, later`), so tests need no Electron.
- **Engine**: a press becomes learn / pick (Set up) / fire (Use). States: running, ok, failed, armed, busy, paused, empty,
  guarded, idle. At most 4 calls per key and 32 in total at once; more presses are refused, never queued.
- **IPC**: one channel `call(name, args)` with the allow-list `CALLS` in main.js; changes only through the allow-list in hub.js.

## Codes (core/codes.js)

`k<mods>:<scan>` key, `h<page>:<bytes>` HID report, `m|c|p|b<ch>:<n>[=value]` MIDI. Stream Dock reports are reduced to
`41 43 4b <key>`: byte 9 is the key, byte 10 the state (newer models also report the release).

## Data (schema 3, userData/config.json)

`devices[]` {id, kind, container, layoutId, custom, bindings code -> {tile, text}}, `profiles[]` {name, keys[deviceId][tile]},
`activeProfile`, `settings`. Written atomically, previous file in `.bak`; a damaged file is put aside, never overwritten; a
file of a newer version stops the start. Schema 1/2 (WebHID) is migrated: commands stay, keypads are learned again, MIDI stays.
Pads are recognised by the Windows ContainerId (same socket or serial number), otherwise by kind when only one is free and only
one such pad is there. A pad that stands in this way does not overwrite the remembered socket: the right one gets its place back.

## Nothing fires or fails unseen

- While a new pad is looked for (`hub.discovering`) known pads only report themselves. Hiding or minimising the window ends
  Set up, learning and looking (`gone`); on other pages the banner "Set up" stays visible.
- `main.js remind()`: a failed key, a press while locked, the first press of a "2x" key, or a press while "Set up" is on, becomes a Windows message when our window is not in front
  (setting `notify`); in the window a failure is a toast on every page, the same one only once in 9 s.
- Second press (`confirm`): counts from 0.6 s to 3 s after the first; every press that comes too early starts the 0.6 s again (user decision 2027-01-02).
- A "down" within 30 ms after the "up" of the same key is contact chatter, not a press. Knob turns are exempt.
- `model.bindingOf()` is the only way from a code to a key: keys that the chosen picture does not have mean nothing, their commands stay stored.
- Another Launchpad model loads the key numbers of that model, learned keys of that pad are replaced (user decision 2027-01-02), Undo brings them back.
- HID reports: once a device has sent an empty report, a code counts again only after the next empty one (media keys from the start). Pads that never
  send one: every report is a press.
- The page changes single fields with `patchKey`, never the whole key. A new drawing waits until the mouse button is up (`app.js everything()`).
- A backup is checked by `model.checkBackup`; `load()` itself takes anything and keeps what is valid.
- Guard, arming and the swallow window use a clock that only goes forward (`clock`), `now` is only for `{time}`. Armed keys end by
  identity, not by comparing times: timers may end a little early.
- Learning ignores a pad until it was silent for 250 ms after a learned key (macros, two collections send more than one code).
- `reachesOthers(code)` (codes.js): keys the program in front gets too, all but F13..F24 and Ctrl+Shift+Alt+key. The snapshot lists them as
  `loud`; the page warns while learning, at the end and beside the key (`BX.dialogs.loud`).
- "While turned" exists only for plain calls without a second press (`cleanKey`).

## Decisions

- **Raw Input instead of WebHID** (2027-01-01): Windows opens keyboard collections exclusively, so WebHID never gets the
  keys of a plain keypad. Raw Input does, in the background, and names the device. Price: the key also reaches the
  program in front; hence the advice F13..F24. koffi calls the Windows functions (no compiler, no own native module).
- **Bindings belong to the pad, commands to the profile** (2027-01-01): learned once, valid in all profiles.
- **No retry** (2027-01-01): a repeated call could switch a relay twice.
- **No display or backlight control of pads with a screen**: EezBotFun (USB serial, "cus" frames) and Stream Dock have known
  protocols, see `~/knowledge/hw/`; not built, no such pad has been on this computer.

## Not verified on real hardware

No keypad or Launchpad was connected while this was built. Verified on this computer: Raw Input registration, a played-in
key, the device list with ids and containers. From documents: all pad pictures, Stream Dock bytes, Launchpad messages.

## Icons

`build/icon.svg` (full emblem) and `build/icon-small.svg` (16 to 32 px: taskbar, tray, title bar) -> `npx electron tools/make-icon.js`.
Window and tray get `icon.ico`, so Windows takes the size that fits the screen; the title bar uses `icon-small.png`.
