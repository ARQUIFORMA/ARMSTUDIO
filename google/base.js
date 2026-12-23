/** @OnlyCurrentDoc */
// La línea anterior limita el permiso a esta hoja: el código no puede ver ninguna otra.

// Repositorio y rama donde está la web en GitHub.
const REPO = 'ARQUIFORMA/ARMSTUDIO';
const RAMA = 'main';

// Funciones de JavaScript que Google todavía no incluye.
if (!globalThis.structuredClone) globalThis.structuredClone = (v) => JSON.parse(JSON.stringify(v));
if (!globalThis.crypto) globalThis.crypto = { randomUUID: () => Utilities.getUuid() };
if (!Object.hasOwn) Object.hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
if (!Array.prototype.at) Object.defineProperty(Array.prototype, 'at', { value(i) { return this[i < 0 ? this.length + i : i]; } });
