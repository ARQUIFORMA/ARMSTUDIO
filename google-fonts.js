// Trae una familia de Google Fonts para guardarla en la propia web. Funciona en el navegador y en Node.
const get = (url, headers) => fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(15_000) });

/** Descarga la familia para servirla desde nuestra web. Devuelve [{weight, style, data}]. */
export async function fromGoogle(name, headers) {
  if (!/^[\p{L}\p{N} ]{2,60}$/u.test(name)) throw new Error('Escribe el nombre tal como aparece en Google Fonts.');
  let css = '';
  try {
    for (const axis of [':wght@300;400;500;600;700', ':wght@400;700', '']) {
      const res = await get(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(name)}${axis}&display=swap`, headers);
      if (res.ok) {
        css = await res.text();
        break;
      }
    }
  } catch {
    throw new Error('No se ha podido conectar con Google Fonts. Inténtalo más tarde o sube el archivo.');
  }
  if (!css) throw new Error(`Google Fonts no tiene «${name}». Revisa cómo se escribe o sube el archivo.`);
  // En las variables, varios grosores comparten el mismo archivo.
  const files = new Map();
  for (const [block] of css.matchAll(/@font-face\s*\{[^}]*\}/g)) {
    const range = /unicode-range:([^;]*)/.exec(block)?.[1];
    if (range && !range.includes('U+0000-00FF')) continue;
    const url = /url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.woff2)\)/.exec(block)?.[1];
    const weight = Number(/font-weight:\s*(\d+)/.exec(block)?.[1]);
    if (url && weight) files.set(url, [...(files.get(url) ?? []), weight]);
  }
  if (!files.size) throw new Error(`«${name}» no incluye las letras del español.`);
  return Promise.all([...files].map(async ([url, weights]) => {
    const res = await get(url).catch(() => null);
    if (!res?.ok) throw new Error('La descarga de la tipografía ha fallado. Inténtalo de nuevo.');
    const [min, max] = [Math.min(...weights), Math.max(...weights)];
    return { weight: min === max ? String(min) : `${min} ${max}`, style: 'normal', data: await res.blob() };
  }));
}
