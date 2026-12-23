import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { googleCode } from '../tools/crear.js';
import { fakeGoogle, world } from '../tools/prueba/simulador.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arm-'));
after(() => fs.rmSync(dir, { recursive: true }));
const { github, google, code } = world(dir);
const key = (c) => c.repeat(64);
let admin;
let editor;

const call = (method, at, { token, body, data } = {}) => JSON.parse(google.post(JSON.stringify({ method, path: at, token, body, data })));
const good = (r) => { assert.equal(r.status, 200, r.error); return r; };
const bad = (r, status) => assert.equal(r.status, status, JSON.stringify(r).slice(0, 200));
const edit = (changes, token = editor) => call('POST', 'changes', { token, body: { changes } });
const page = (f) => github.file(f)?.toString();
const webp = Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBPVP8 '), Buffer.alloc(40, 200)]);
const photo = (token = editor) => call('POST', `media?w=900&h=600&sizes=512,900&lengths=${webp.length},${webp.length}`, { token, data: Buffer.concat([webp, webp]).toString('base64') });

test('el archivo para Google está al día', () => {
  assert.equal(fs.readFileSync(path.join(root, 'google/Codigo.gs'), 'utf8'), googleCode(), 'Ejecuta: node tools/crear.js');
});

test('instalar conecta la web y no cambia nada más', () => {
  assert.match(page('config.js'), /API = "https:\/\/script\.google\.com/);
  assert.match(page('index.html'), /data-api="https:\/\/script\.google\.com/);
  assert.equal(github.log().length, 2);
  assert.match(google.alerts[0], new RegExp(code));
  // Una segunda vez conserva los datos.
  google.answers.push('https://script.google.com/macros/s/PRUEBA/exec');
  google.menu('instalar');
  assert.equal(github.log().length, 2);
});

test('una clave de GitHub incorrecta no se guarda', () => {
  const g = fakeGoogle(github, ['github_pat_otra']);
  g.menu('instalar');
  assert.ok(!g.props.has('GITHUB'));
  assert.match(g.alerts[0], /clave de GitHub/);
});

test('la primera cuenta exige el código y solo sirve una vez', () => {
  const body = { username: 'Admin', name: 'Admin', secret: key('a') };
  bad(call('POST', 'setup', { body: { ...body, code: 'mal' } }), 403);
  bad(call('POST', 'setup', { body: { ...body, code: '' } }), 403);
  admin = good(call('POST', 'setup', { body: { ...body, code } })).token;
  bad(call('POST', 'setup', { body: { ...body, username: 'otra', code } }), 403);
  assert.ok(!JSON.stringify([...google.props]).includes(key('a')));
});

test('sin entrar no se puede leer ni cambiar nada', () => {
  assert.equal(call('GET', 'me').user, null);
  for (const [m, p] of [['GET', 'content'], ['POST', 'changes'], ['POST', 'media'], ['POST', 'fonts'], ['POST', 'projects'], ['DELETE', 'projects/x'], ['GET', 'requests'], ['GET', 'users'], ['PATCH', 'settings'], ['GET', 'versions'], ['GET', 'backup']]) {
    bad(call(m, p, { token: 'inventado', body: {} }), 401);
  }
});

test('un editor cambia contenido, pero no usuarios, ajustes ni copias', () => {
  good(call('POST', 'users', { token: admin, body: { username: 'laura', name: 'Laura', secret: key('b'), role: 'editor' } }));
  bad(call('POST', 'users', { token: admin, body: { username: 'laura', secret: key('b') } }), 409);
  bad(call('POST', 'login', { body: { username: 'laura', secret: key('c') } }), 401);
  editor = good(call('POST', 'login', { body: { username: ' Laura ', secret: key('b') } })).token;
  for (const [m, p] of [['GET', 'users'], ['PATCH', 'settings'], ['GET', 'versions'], ['GET', 'backup'], ['GET', 'requests']]) bad(call(m, p, { token: editor, body: {} }), 403);
  const r = good(call('GET', 'content', { token: editor }));
  assert.ok(!('notifyEmail' in r.settings));
});

test('guardar publica solo las páginas que cambian, con el texto escapado', () => {
  const list = page('proyectos.html');
  const n = github.log().length;
  good(edit([{ path: 'home.quote', value: 'Hola <script>alert(1)</script>' }]));
  assert.ok(page('index.html').includes('Hola &lt;script&gt;') && !page('index.html').includes('<script>alert'));
  assert.equal(page('proyectos.html'), list);
  assert.equal(github.log().length, n + 1);
  bad(edit([{ path: 'home.quote', value: 'Otro', prev: 'texto viejo' }]), 409);
  bad(edit([{ path: 'home.__proto__', value: 'x' }]), 400);
  bad(edit([{ path: 'projects.nada.title', value: 'x' }]), 409);
});

test('si GitHub falla no se guarda nada, y si alguien se adelanta se reintenta', () => {
  github.down = 500;
  bad(edit([{ path: 'home.aboutTitle', value: 'Perdido' }]), 502);
  github.down = 0;
  assert.notEqual(good(call('GET', 'content', { token: editor })).content.home.aboutTitle, 'Perdido');
  github.beforeRef = () => github.push('LEEME.txt', 'hola');
  good(edit([{ path: 'home.aboutTitle', value: 'Sobre nosotras' }]));
  assert.ok(page('index.html').includes('Sobre nosotras') && page('LEEME.txt') === 'hola');
});

test('las fotos se comprueban y entran en la web al guardar', () => {
  bad(call('POST', 'media?w=9&h=9&sizes=9&lengths=8', { token: editor, data: Buffer.from('<script>').toString('base64') }), 415);
  bad(call('POST', 'media?w=9&h=9&sizes=9&lengths=5', { token: editor, data: webp.toString('base64') }), 400);
  const n = github.log().length;
  const { id } = good(photo());
  assert.equal(github.log().length, n);
  const r = good(call('POST', 'projects', { token: editor, body: { title: 'Ático Ñu', category: 'viviendas', text: 'Con luz', images: [{ id }] } }));
  assert.equal(r.path, '/proyectos-viviendas/ático-ñu');
  assert.equal(github.log().length, n + 1);
  assert.deepEqual(github.file(`media/${id}-512.webp`), webp);
  assert.ok(page('proyectos-viviendas/ático-ñu.html').includes(`/ARMSTUDIO/media/${id}-900.webp`));
  assert.ok(page('proyectos.html').includes('ÁTICO ÑU') && page('sitemap.xml').includes('%C3%A1tico'));
  assert.ok(good(call('GET', 'content', { token: editor })).media[id]);

  good(edit([{ path: `projects.${r.item.id}.hidden`, value: true }]));
  assert.ok(!page('proyectos-viviendas/ático-ñu.html') && !page('proyectos.html').includes('ÁTICO ÑU'));
  good(call('POST', `projects/${r.item.id}/move`, { token: editor, body: { dir: -1 } }));
  good(call('DELETE', `projects/${r.item.id}`, { token: editor }));
  bad(call('DELETE', `projects/${r.item.id}`, { token: editor }), 404);
});

test('tipografía y posición: solo valores válidos, y la web los aplica', () => {
  const data = fs.readFileSync(path.join(root, 'public/fonts/italiana-400.woff2')).toString('base64');
  const add = (name, d = data) => call('POST', 'fonts', { token: editor, body: { name, faces: [{ weight: '700', style: 'normal', data: d }] } });
  bad(add('x', Buffer.from('<script>').toString('base64')), 415);
  bad(add('a"}b'), 400);
  bad(add('lora'), 409);
  const { font } = good(add('Mi Letra'));
  assert.ok(github.file(`fonts/${font.faces[0].file}`));
  for (const [p, value] of [['style.roles.jost', 'nada'], ['style.roles.otro', 'lora'], ['style.items.home.nada', { x: 10 }], ['style.items.home.quote', { x: 9999 }], ['style.items.home.quote', { align: 'left;color:red' }], ['style.items.style.items.home.quote', { x: 10 }], ['style.items.home.hero', { x: 10 }], ['style.__proto__.x', true]]) bad(edit([{ path: p, value }]), 400);
  good(edit([{ path: 'style.roles.jost', value: 'lora', prev: null }, { path: 'style.items.home.quote', value: { font: font.id, align: 'left', x: -40 }, prev: null }, { path: 'style.flip.about', value: true, prev: null }]));
  const html = page('index.html');
  assert.ok(html.includes(':root{--jost:"arm-lora"}') && html.includes(`url(/ARMSTUDIO/fonts/${font.faces[0].file})`) && html.includes('class="about flip"'));
  assert.ok(html.includes(`<p class="t quote mv" style="font-family:&#39;arm-${font.id}&#39;,sans-serif;text-align:left;--x:-40px;--y:0px">`));
  bad(call('DELETE', `fonts/${font.id}`, { token: editor }), 409);
  good(edit([{ path: 'style.items.home.quote', value: null }]));
  good(call('DELETE', `fonts/${font.id}`, { token: editor }));
});

test('las publicaciones salen solo con la sección activada', () => {
  const { id } = good(photo());
  const r = good(call('POST', 'posts', { token: editor, body: { title: 'Obra nueva', text: 'Texto', images: [{ id }] } }));
  assert.ok(!page('publicaciones/index.html'));
  good(call('PATCH', 'settings', { token: admin, body: { showPosts: true, notifyEmail: 'a@b.es' } }));
  assert.ok(page('publicaciones/index.html').includes('Obra nueva') && page(`${r.path.slice(1)}.html`).includes(' de 20'));
  assert.ok(page('index.html').includes('href="/ARMSTUDIO/publicaciones/"'));
});

test('cambiar a un dominio propio rehace los enlaces', () => {
  bad(call('PATCH', 'settings', { token: admin, body: { siteUrl: 'javascript:alert(1)' } }), 400);
  good(call('PATCH', 'settings', { token: admin, body: { siteUrl: 'https://www.armstudi0.com/' } }));
  assert.ok(!page('index.html').includes('/ARMSTUDIO/') && page('index.html').includes('rel="canonical" href="https://www.armstudi0.com/"'));
  assert.match(page('config.js'), /BASE = ""/);
  good(call('PATCH', 'settings', { token: admin, body: { siteUrl: 'https://arquiforma.github.io/ARMSTUDIO' } }));
  assert.ok(page('index.html').includes('content="noindex"'));
});

test('el formulario guarda, avisa y frena los abusos', () => {
  const sendIt = (more) => call('POST', 'contacto', { body: { nombre: '=HYPERLINK("x")', email: 'a@b.com', mensaje: 'Hola', ms: 5000, ...more } });
  bad(sendIt({ email: 'mal' }), 400);
  good(sendIt({ web: 'spam' }));
  good(sendIt({ ms: 100 }));
  good(sendIt());
  google.mailFails = true;
  good(sendIt({ nombre: 'Ana' }));
  assert.equal(google.mails.length, 1);
  assert.equal(google.mails[0].replyTo, 'a@b.com');
  const { requests } = good(call('GET', 'requests', { token: admin }));
  assert.deepEqual(requests.map((r) => [r.name, r.notifyError]), [['Ana', true], ['=HYPERLINK("x")', false]]);
  const { id } = requests[1];
  good(call('PATCH', `requests/${id}`, { token: admin, body: { status: 'contactada', notes: '+34 600', followUp: '2026-02-01' } }));
  const r = good(call('GET', 'requests', { token: admin })).requests[1];
  assert.deepEqual([r.status, r.notes, r.followUp, r.name], ['contactada', '+34 600', '2026-02-01', '=HYPERLINK("x")']);
  bad(call('PATCH', `requests/${id}`, { token: admin, body: { status: 'otra' } }), 400);
  good(call('DELETE', `requests/${id}`, { token: admin }));
  for (let i = 0; i < 18; i += 1) good(sendIt());
  bad(sendIt(), 429);
});

test('se puede volver a una versión anterior y descargar una copia sin contraseñas', () => {
  const quote = () => good(call('GET', 'content', { token: admin })).content.home.quote;
  good(edit([{ path: 'home.quote', value: 'x'.repeat(11000) }]));
  good(edit([{ path: 'home.quote', value: 'Nueva' }]));
  const { versions } = good(call('GET', 'versions', { token: admin }));
  good(call('POST', `versions/${versions[0].id}/restore`, { token: admin }));
  assert.equal(quote(), 'x'.repeat(11000));
  assert.ok(page('index.html').includes('xxx'));
  const copy = JSON.stringify(good(call('GET', 'backup', { token: admin })));
  assert.ok(copy.includes('solicitudes') && !/lock|USUARIOS|github_pat/.test(copy));
});

test('contraseñas y permisos: cierran sesiones y siempre queda un administrador', () => {
  const other = good(call('POST', 'login', { body: { username: 'laura', secret: key('b') } })).token;
  bad(call('POST', 'password', { token: other, body: { current: key('x'), secret: key('d') } }), 403);
  good(call('POST', 'password', { token: other, body: { current: key('b'), secret: key('d') } }));
  bad(call('GET', 'content', { token: editor }), 401);
  good(call('GET', 'content', { token: other }));
  const { users } = good(call('GET', 'users', { token: admin }));
  const id = (n) => users.find((u) => u.username === n).id;
  good(call('DELETE', `users/${id('laura')}`, { token: admin }));
  bad(call('GET', 'content', { token: other }), 401);
  bad(call('PATCH', `users/${id('admin')}`, { token: admin, body: { role: 'editor' } }), 400);
  bad(call('DELETE', `users/${id('admin')}`, { token: admin }), 400);
  google.menu('nuevoCodigo');
  good(call('POST', 'setup', { body: { username: 'nueva', secret: key('e'), code: google.props.get('CODIGO') } }));
});

test('demasiados intentos fallidos bloquean la entrada', () => {
  for (let i = 0; i < 8; i += 1) bad(call('POST', 'login', { body: { username: 'admin', secret: key('z') } }), 401);
  bad(call('POST', 'login', { body: { username: 'admin', secret: key('a') } }), 429);
});
