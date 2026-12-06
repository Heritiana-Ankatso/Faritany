// The Faritany engine compiled to WebAssembly, for a Web Worker or Node 18+.
//
//   import { FaritanyEngine } from './faritany-engine.js';
//   const engine = await FaritanyEngine.load(new URL('./faritany_engine.wasm', import.meta.url));
//   engine.command('newgame 20 24 0 0\nplay 10 11\nset level 3');
//   const reply = engine.command('bestmove');   // "= 11 12\n\n"
//
// The protocol is the native program's (engine/README.md). A search blocks the
// calling thread for up to the level's time cap, so apps call it from a worker.

export class FaritanyEngine {
  constructor(instance) {
    this.exports = instance.exports;
    this.encoder = new TextEncoder();
    this.decoder = new TextDecoder();
  }

  /** Load from a URL, a Response, or the bytes of the .wasm file. */
  static async load(source) {
    const imports = { env: { now_ms: () => performance.now() } };
    let bytes;
    if (source instanceof ArrayBuffer || ArrayBuffer.isView(source)) bytes = source;
    else bytes = await (source instanceof Response ? source : await fetch(source)).arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes, imports);
    return new FaritanyEngine(instance);
  }

  /** Send one or more command lines; returns the answers as text. */
  command(text) {
    const bytes = this.encoder.encode(text);
    const ptr = this.exports.fe_alloc(bytes.length);
    new Uint8Array(this.exports.memory.buffer, ptr, bytes.length).set(bytes);
    const out = this.exports.fe_command();
    const len = this.exports.fe_output_len();
    return this.decoder.decode(new Uint8Array(this.exports.memory.buffer, out, len));
  }

  /** The answers of `command` as { ok, text } records, one per command. */
  static replies(text) {
    return text
      .split('\n\n')
      .filter((r) => r.length)
      .map((r) => ({ ok: r.startsWith('='), text: r.slice(1).trim() }));
  }
}
