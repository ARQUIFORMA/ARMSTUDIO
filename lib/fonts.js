// Tipografías añadidas: comprobación del archivo e importación desde Google Fonts.
import { ContentError } from './content.js';

export function sniffFont(b) {
  const tag = b.subarray(0, 4).toString('latin1');
  return { wOF2: 'woff2', wOFF: 'woff', OTTO: 'otf', true: 'ttf', '\0\x01\0\0': 'ttf' }[tag] ?? null;
}

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const get = (url) => fetch(url, { headers: { 'User-Agent': UA }, redirect: 'error', signal: AbortSignal.timeout(15_000) });

/** Descarga la familia para servirla desde nuestra web. Devuelve [{weight, style, data}]. */
export async function fromGoogle(name) {
  if (!/^[\p{L}\p{N} ]{2,60}$/u.test(name)) throw new ContentError('Escribe el nombre tal como aparece en Google Fonts.');
  let css = '';
  try {
    for (const axis of [':wght@300;400;500;600;700', ':wght@400;700', '']) {
      const res = await get(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(name)}${axis}&display=swap`);
      if (res.ok) {
        css = await res.text();
        break;
      }
    }
  } catch {
    throw new ContentError('No se ha podido conectar con Google Fonts. Inténtalo más tarde o sube el archivo.', 502);
  }
  if (!css) throw new ContentError(`Google Fonts no tiene «${name}». Revisa cómo se escribe o sube el archivo.`, 404);
  // En las variables, varios grosores comparten el mismo archivo.
  const files = new Map();
  for (const [block] of css.matchAll(/@font-face\s*\{[^}]*\}/g)) {
    const range = /unicode-range:([^;]*)/.exec(block)?.[1];
    if (range && !range.includes('U+0000-00FF')) continue;
    const url = /url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.woff2)\)/.exec(block)?.[1];
    const weight = Number(/font-weight:\s*(\d+)/.exec(block)?.[1]);
    if (url && weight) files.set(url, [...(files.get(url) ?? []), weight]);
  }
  if (!files.size) throw new ContentError(`«${name}» no incluye las letras del español.`);
  return Promise.all([...files].map(async ([url, weights]) => {
    const res = await get(url).catch(() => null);
    const data = res?.ok ? Buffer.from(await res.arrayBuffer()) : Buffer.alloc(0);
    if (sniffFont(data) !== 'woff2') throw new ContentError('La descarga de la tipografía ha fallado. Inténtalo de nuevo.', 502);
    const [min, max] = [Math.min(...weights), Math.max(...weights)];
    return { weight: min === max ? String(min) : `${min} ${max}`, style: 'normal', data };
  }));
}
