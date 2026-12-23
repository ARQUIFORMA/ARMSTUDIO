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
const FILE = '`/media/${id}-${size}.${ext}`';
const nav = (s) => s.replace(/location\.href = ([^;]+);/g, 'demo.go($1);').replaceAll('location.pathname', 'encodeURI(demo.path)').replace(/history\.replaceState\(null, '', ([^)]+)\)/g, 'location.hash = $1');

write('index.html', fs.readFileSync(path.join(here, 'index.html')));
write('js/demo.js', fs.readFileSync(path.join(here, 'demo.js'), 'utf8').replaceAll("'./lib/", "'./"));
write('js/render.js', swap(swap(read('lib/render.js'), FILE, 'demo.file(id, size, ext)'), '../public/look.js', './look.js'));
write('js/content.js', swap(swap(read('lib/content.js'), "import crypto from 'node:crypto';\n", ''), '../public/look.js', './look.js'));
write('js/look.js', swap(read('public/look.js'), '`/fonts/${file}`', 'demo.font(file)'));
write('js/common.js', swap(read('public/panel/common.js'), FILE, 'demo.file(id, size, ext)'));
write('js/editor.js', nav(swap(swap(read('public/editor.js'), '/panel/common.js', './common.js'), '/look.js', './look.js')));
write('js/panel.js', nav(swap(read('public/panel/panel.js'), "'/media/n4DklPpV2nDBGs3q3zi6ny4nz8-512.webp'", "demo.file('n4DklPpV2nDBGs3q3zi6ny4nz8', 865, 'webp')")));
write('js/site.js', read('public/site.js'));
write('js/start.js', read('public/start.js'));
const css = read('public/site.css').replaceAll('/fonts/', '../f/');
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
