// Genera la vista previa sin servidor: node tools/vista-previa/crear.js <carpeta de salida>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '../..');
const out = process.argv[2];
if (!out) throw new Error('Indica la carpeta de salida.');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const write = (f, data) => {
  fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true });
  fs.writeFileSync(path.join(out, f), data);
};
const swap = (s, from, to) => {
  if (!s.includes(from)) throw new Error(`No se encuentra: ${from}`);
  return s.replaceAll(from, to);
};
write('index.html', fs.readFileSync(path.join(here, 'index.html')));
write('js/demo.js', fs.readFileSync(path.join(here, 'demo.js')));
write('js/render.js', swap(read('public/render.js'), '`/media/${id}-${size}.${ext}`', 'demo.file(id, size, ext)'));
write('js/look.js', read('public/look.js'));
write('js/content.js', swap(read('lib/content.js'), '../public/look.js', './look.js'));
write('js/config.js', "export const API = 'demo';\nexport const BASE = '';\nexport const RAW = '-';\n");
write('js/google-fonts.js', "export const fromGoogle = async () => { throw new Error('Aquí solo puedes probar a subir un archivo. En la web de verdad sí se traen de Google Fonts.'); };\n");
let common = swap(swap(read('public/panel/common.js'), '../config.js', './config.js'), '../google-fonts.js', './google-fonts.js');
common = swap(common, 'local.get(`${id}-${size}.${ext}`) ?? `${BASE}/media/${id}-${size}.${ext}`', 'demo.file(id, size, ext)');
common = swap(common, 'location.href = link(url);', 'demo.go(url);');
common = swap(common, "new URLSearchParams(location.search).get('pagina') || '/'", 'demo.path');
common = swap(common, 'export function link(url) {', 'export function link(url) {\n  if (demo) return url;');
write('js/common.js', common);
write('js/editor.js', swap(read('public/editor.js'), './panel/common.js', './common.js'));
write('js/panel.js', swap(read('public/panel/panel.js'), "history.replaceState(null, '', `#${shown}`)", 'location.hash = shown'));
write('js/site.js', read('public/site.js'));
write('js/start.js', read('public/start.js'));
const css = read('public/site.css').replaceAll('url(fonts/', 'url(../f/');
write('css/site.css', css);
write('css/site-fonts.css', css.match(/@font-face\{[^}]+\}/g).join('\n'));
for (const [from, to] of [['public/editor.css', 'editor'], ['public/panel/ui.css', 'ui'], ['public/panel/panel.css', 'panel']]) write(`css/${to}.css`, read(from));
for (const f of fs.readdirSync(path.join(root, 'public/fonts'))) write(`f/${f}`, fs.readFileSync(path.join(root, 'public/fonts', f)));
write('data/content.json', read('seed/content.json'));
write('data/fonts.json', read('seed/fonts.json'));
// Un solo tamaño por foto y nombres cortos.
const media = JSON.parse(read('seed/media.json'));
Object.entries(media).forEach(([id, m], i) => {
  const size = m.sizes.at(-1);
  m.f = `${i}.${m.ext}`;
  write(`m/${m.f}`, fs.readFileSync(path.join(root, 'public/media', `${id}-${size}.${m.ext}`)));
  m.sizes = [size];
});
write('data/media.json', JSON.stringify(media));
