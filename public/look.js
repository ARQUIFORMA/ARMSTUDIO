// Aspecto que se puede cambiar desde el editor. Lo usan el servidor y el navegador.
export const fontUrl = (file) => `/fonts/${file}`;

/** Grupos de textos que comparten tipografía en el diseño original. */
export const ROLES = {
  jost: ['Menú, botones, pie y textos de portada', ['--jost']],
  dmserif: ['Títulos de la portada y del pie', ['--dmserif']],
  raleway: ['Títulos de servicios, frase y contacto', ['--raleway']],
  inter: ['Textos de servicios y formulario', ['--inter', '--inter-var']],
  cormorant: ['Títulos de los proyectos', ['--cormorant']],
  mulish: ['Textos de los proyectos', ['--mulish', '--switzer']],
};

const FORMATS = { woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' };

/** Las originales conservan su nombre; el resto usa uno propio para no chocar con las del ordenador. */
export const family = (font) => (font.original ? font.name : `arm-${font.id}`);
export const faceCss = (font) => (font.original ? '' : font.faces.map((f) =>
  `@font-face{font-family:"${family(font)}";src:url(${fontUrl(f.file)}) format("${FORMATS[f.file.split('.').pop()]}");font-weight:${f.weight};font-style:${f.style};font-display:swap}`).join(''));

export function rolesCss(roles, fonts) {
  const vars = Object.entries(roles).filter(([role, id]) => ROLES[role] && fonts[id])
    .flatMap(([role, id]) => ROLES[role][1].map((v) => `${v}:"${family(fonts[id])}"`));
  return vars.length ? `:root{${vars.join(';')}}` : '';
}

/** Estilo en línea de un elemento: tipografía, alineación y desplazamiento. */
export function itemStyle(item, fonts) {
  if (!item) return '';
  return [
    item.font && fonts[item.font] && `font-family:'${family(fonts[item.font])}',sans-serif`,
    item.align && `text-align:${item.align}`,
    (item.x || item.y) && `--x:${item.x || 0}px;--y:${item.y || 0}px`,
  ].filter(Boolean).join(';');
}
