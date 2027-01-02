'use strict';
// MIDI of the page (Web MIDI exists only here): hands every message to the program and sends its lights to the pads.
// Opened only when a MIDI pad is in the list or is being looked for, because Windows gives a MIDI port to one program only.
(() => {
  const { S, t, toast } = BX;
  let access = null, asked = null, wanted = '[]';

  const ports = () => [...access.inputs.values()].filter((p) => p.state === 'connected').map((p) => ({ name: p.name || 'MIDI' }));
  /** Opens the ports of our pads (all of them while a new pad is being looked for) and gives the others back. */
  function attach() {
    const names = JSON.parse(wanted);
    for (const input of access.inputs.values()) {
      if (!names || names.includes(input.name || 'MIDI')) input.onmidimessage = (e) => {
        if (e.data[0] >= 0x80 && e.data[0] < 0xf0) window.bxxf.midi(input.name || 'MIDI', Array.from(e.data.subarray(0, 3))); // clock and SysEx stay here
      };
      else if (input.connection !== 'closed') { input.onmidimessage = null; input.close(); }
    }
  }
  const listen = () => { attach(); BX.call('ports', ports()); };
  /** Windows calls the second port of a pad MIDIIN2 (...) and MIDIOUT2 (...). */
  const output = (name) => [...access.outputs.values()].find((o) => o.state === 'connected' && (o.name === name || o.name === name.replace(/^MIDIIN/, 'MIDIOUT')));

  BX.midi = {
    /** @param {boolean} on  @param {string[]|null} names ports of our pads, null: all */
    want(on, names) {
      const before = wanted;
      wanted = JSON.stringify(on ? names : []);
      if (access && wanted !== before) attach();
      if (!on || asked) return;
      asked = navigator.requestMIDIAccess({ sysex: true }).then((a) => {
        access = a;
        let soon = null;
        const state = new Map();
        a.onstatechange = ({ port }) => { // also comes when we open or close a port ourselves
          if (state.get(port.id) === port.state && port.connection !== 'pending') return;
          state.set(port.id, port.state);
          clearTimeout(soon); soon = setTimeout(listen, 200);
        };
        for (const p of [...a.inputs.values(), ...a.outputs.values()]) state.set(p.id, p.state);
        listen();
      }).catch((error) => { asked = null; if (!S.midiTold) { S.midiTold = true; toast(t('MIDI is not available: {error}', { error: error.message }), { bad: true }); } });
    },
    send({ port, messages }) {
      const out = access && output(port);
      if (!out) return;
      for (const m of messages) { try { out.send(m); } catch { return; } } // unplugged just now: statechange follows
    },
  };
})();
