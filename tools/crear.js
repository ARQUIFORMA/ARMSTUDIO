// Prepara lo que se sube a cada sitio:
//   node tools/crear.js            une el código de Google en google/Codigo.gs
//   node tools/crear.js <carpeta>  crea además la web para GitHub Pages en esa carpeta
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRenderer } from '../public/render.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const json = (f) => JSON.parse(read(`seed/${f}.json`));
export const SITE = 'https://arquiforma.github.io/ARMSTUDIO';

const sources = ['site.css', 'site.js', 'start.js'];
const version = crypto.createHash('sha1').update(sources.map((f) => read(`public/${f}`)).join('')).digest('hex').slice(0, 8);

/** Apps Script no entiende import ni export: cada archivo va en su propia función. */
function wrap(file) {
  const names = [];
  const code = read(file)
    .replace(/^import .*\n/gm, '')
    .replace(/^export (const|class|function) (\w+)/gm, (_, kind, name) => { names.push(name); return `${kind} ${name}`; });
  return `// ---- ${file}\nconst { ${names.join(', ')} } = (() => {\n${code.trimEnd()}\nreturn { ${names.join(', ')} };\n})();\n`;
}
export function googleCode() {
  return ['// Código de la web de ARM Studio para Google. Generado con: node tools/crear.js\n', read('google/base.js'), `const VERSION = '${version}';\n`,
    ...['public/look.js', 'lib/content.js', 'public/render.js'].map(wrap), '// ---- google/servidor.js', read('google/servidor.js')].join('\n');
}

/** Datos con los que empieza la web. La hoja de Google los copia al instalar. */
export const start = () => ({
  content: json('content'), media: json('media'), fonts: json('fonts'),
  settings: { showWhatsapp: false, whatsapp: '34633311337', showPosts: false, notifyEmail: '', siteUrl: SITE },
});

export function createSite(out) {
  fs.cpSync(path.join(root, 'public'), out, { recursive: true });
  const state = start();
  const base = SITE.replace(/^https:\/\/[^/]+/, '');
  const files = {
    ...createRenderer({ ...state, edit: false, user: null, origin: SITE, base, api: '', version }).files(),
    'config.js': read('public/config.js').replace("BASE = ''", `BASE = '${base}'`),
    'inicio.json': JSON.stringify(state),
    '.nojekyll': '',
  };
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(out, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.writeFileSync(path.join(root, 'google/Codigo.gs'), googleCode());
  if (process.argv[2]) createSite(path.resolve(process.argv[2]));
}
