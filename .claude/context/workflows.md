# Workflows

| What | Command |
|---|---|
| Start | `npm start` |
| All tests (about 30 s) | `npm test` (unit + coverage gate, the program with played-in pads, code index) |
| One part | `npm run test:unit`, `npm run test:ui`, `node --test test/ui/use.test.js` |
| Missing translations | `node tools/texts.js` |
| Code index | `python tools/gen_context.py` |
| Installer (unsigned) | `npm run dist` -> `dist/BumbleBXXFire-Setup-<version>.exe` |
| Pictures and films | `npm run media` -> `docs/media/{de,en}` |
| Icon from build/icon.svg | `npm run icon` |

## Gotchas

- Test mode: `BXXF_TEST=1 BXXF_DATA=<folder>` (no tray, no single instance, `global.bxxfTest`); `BXXF_RAW=1` adds the real
  Raw Input. Ignored in the packaged program.
- The page reports the real MIDI ports at any time; `ports()` of test/ui/lib.js switches that off.
- `BXXF_SHOW=1 node --test test/adapters.test.js` prints the HID devices of this computer with ids and container.
- Built-in devices share the container `00000000-0000-0000-FFFF-FFFFFFFFFFFF`; they are told apart by USB ids.
- Test and recording windows are invisible and ignore the real mouse (`test/ui/lib.js`); before that the mouse of the user made tests fail.
- Toasts move into an open dialog, otherwise "Undo" cannot be pressed (everything outside a modal dialog is inert).
- No CI, no publishing without the user's OK. electron-builder stays at 26 (27 refuses unsigned builds).
- `AI.md` is published as the text for AI chats on dm5xx.hamradioland.de/start (remoteSwitchWeb `tools/dm5xx.py`, which also takes the films from `docs/media` and the installer from `dist/`): after a change of file format, addresses, films or version run it and upload. `test/ai.test.js` plays its example through the import.
