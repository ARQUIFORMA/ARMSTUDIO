import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createApp } from '../lib/app.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arm-'));
const PASS = 'clave-de-prueba-1';
let server;
let base;
let app;
let admin;
let editor;

const call = async (method, url, { body, cookie, headers = {}, raw } = {}) => {
  const res = await fetch(base + url, {
    method, redirect: 'manual',
    headers: { 'X-Arm': '1', ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: raw ?? (body && JSON.stringify(body)),
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { /* página HTML */ }
  return { status: res.status, headers: res.headers, text, json, cookie: res.headers.get('set-cookie')?.split(';')[0] };
};
const edit = (changes, cookie = editor) => call('POST', '/api/changes', { cookie, body: { changes } });

before(async () => {
  app = createApp({ dataDir, seedDir: path.join(root, 'seed'), publicDir: path.join(root, 'public') });
  server = http.createServer(app.handle);
  await new Promise((r) => { server.listen(0, r); });
  base = `http://localhost:${server.address().port}`;
});
after(() => {
  server.close();
  fs.rmSync(dataDir, { recursive: true });
});

test('la instalación exige el código y solo funciona una vez', async () => {
  const input = { username: 'Admin', name: 'Admin', password: PASS };
  assert.equal((await call('POST', '/api/setup', { body: { ...input, code: 'mal' } })).status, 403);
  assert.equal((await call('POST', '/api/setup', { body: { ...input, password: 'corta', code: app.auth.setupCode } })).status, 400);
  const r = await call('POST', '/api/setup', { body: { ...input, code: app.auth.setupCode } });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  admin = r.cookie;
  assert.equal((await call('POST', '/api/setup', { body: { ...input, username: 'otro', code: app.auth.setupCode } })).status, 403);
  assert.ok(!fs.readFileSync(path.join(dataDir, 'users.json'), 'utf8').includes(PASS));
});

test('un editor entra con su clave y no accede a lo de administración', async () => {
  assert.equal((await call('POST', '/api/users', { cookie: admin, body: { username: 'laura', name: 'Laura', password: PASS } })).status, 200);
  assert.equal((await call('POST', '/api/login', { body: { username: 'laura', password: 'nada' } })).status, 401);
  editor = (await call('POST', '/api/login', { body: { username: 'LAURA', password: PASS } })).cookie;
  for (const url of ['users', 'settings', 'versions', 'backup', 'requests']) {
    assert.equal((await call('GET', `/api/${url}`, { cookie: editor })).status, 403, url);
    assert.equal((await call('GET', `/api/${url}`)).status, 401, url);
  }
  assert.equal((await call('POST', '/api/users', { cookie: editor, body: { username: 'x12', password: PASS, role: 'admin' } })).status, 403);
});

test('sin la cabecera propia o desde otro origen no se acepta nada', async () => {
  assert.equal((await call('POST', '/api/logout', { cookie: editor, headers: { 'X-Arm': '' } })).status, 403);
  assert.equal((await call('POST', '/api/logout', { cookie: editor, headers: { Origin: 'https://malo.example' } })).status, 403);
});

test('los textos se guardan, se ven en la web y se escapan', async () => {
  assert.equal((await edit([{ path: 'home.quote', value: 'Hola <script>alert(1)</script>' }])).status, 200);
  const { text } = await call('GET', '/');
  assert.ok(text.includes('Hola &lt;script&gt;'));
  assert.ok(!text.includes('<script>alert'));
  const page = await call('GET', '/?editar', { cookie: editor });
  assert.ok(!page.text.includes('<script>alert'));
});

test('solo se pueden tocar los campos previstos', async () => {
  for (const p of ['home.nada', 'home.__proto__', 'users.0.role', 'projects.x.title', 'categories.viviendas.anchor', '__proto__.x']) {
    assert.ok((await edit([{ path: p, value: 'x' }])).status >= 400, p);
  }
  assert.equal((await edit([{ path: 'home.hero', value: { id: 'no-existe' } }])).status, 400);
  assert.equal((await edit([{ path: 'home.quote', value: 5 }])).status, 400);
});

test('dos personas cambiando lo mismo: la segunda recibe un aviso', async () => {
  const prev = app.store.content.home.contactTitle;
  assert.equal((await edit([{ path: 'home.contactTitle', value: 'Uno', prev }])).status, 200);
  assert.equal((await edit([{ path: 'home.contactTitle', value: 'Dos', prev }], admin)).status, 409);
  assert.equal(app.store.content.home.contactTitle, 'Uno');
});

let photo;
test('las fotos se comprueban por su contenido', async () => {
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60)]);
  const up = (raw, q = `w=800&h=600&sizes=512&lengths=${raw.length}`, cookie = editor) => call('POST', `/api/media?${q}`, { cookie, raw, headers: { 'Content-Type': 'application/octet-stream' } });
  assert.equal((await up(jpg, undefined, '')).status, 401);
  assert.equal((await up(Buffer.from('<svg onload=alert(1)>'))).status, 415);
  assert.equal((await up(jpg, 'w=800&h=600&sizes=512&lengths=9')).status, 400);
  const r = await up(jpg);
  assert.equal(r.status, 200);
  photo = r.json.id;
  const file = await call('GET', `/media/${photo}-512.jpg`);
  assert.equal(file.headers.get('content-type'), 'image/jpeg');
});

test('crear, ocultar, ordenar, borrar y recuperar un proyecto', async () => {
  const r = await call('POST', '/api/projects', { cookie: editor, body: { title: 'Casa Ñandú', category: app.store.content.categories[0].id, images: [{ id: photo }], facts: [] } });
  assert.equal(r.status, 200);
  const url = encodeURI(r.json.path);
  assert.equal((await call('GET', url)).status, 200);
  assert.ok((await call('GET', '/proyectos')).text.includes('CASA ÑANDÚ'));
  const { id } = r.json.item;
  assert.equal((await edit([{ path: `projects.${id}.hidden`, value: true }])).status, 200);
  assert.equal((await call('GET', url)).status, 404);
  assert.equal((await call('GET', `${url}?editar`)).status, 302);
  assert.equal((await call('GET', `${url}?editar`, { cookie: editor })).status, 200);
  assert.ok(!(await call('GET', '/sitemap.xml')).text.includes('casa-'.concat('%C3%B1')));
  const order = () => app.store.content.projects.map((p) => p.id).join();
  const first = order();
  await call('POST', `/api/projects/${id}/move`, { cookie: editor, body: { dir: -1 } });
  assert.notEqual(order(), first);
  assert.equal((await call('DELETE', `/api/projects/${id}`, { cookie: editor })).status, 200);
  assert.ok(!app.store.content.projects.some((p) => p.id === id));
  const { versions } = (await call('GET', '/api/versions', { cookie: admin })).json;
  assert.match(versions[0].summary, /Borrar proyecto/);
  assert.equal((await call('POST', `/api/versions/${versions[0].id}/restore`, { cookie: admin })).status, 200);
  assert.ok(app.store.content.projects.some((p) => p.id === id));
});

test('las publicaciones solo se ven si la sección está activa', async () => {
  const r = await call('POST', '/api/posts', { cookie: editor, body: { title: 'Nueva obra', text: 'Hola', images: [{ id: photo }] } });
  assert.equal((await call('GET', r.json.path)).status, 404);
  assert.equal((await call('PATCH', '/api/settings', { cookie: admin, body: { showPosts: true } })).status, 200);
  assert.equal((await call('GET', r.json.path)).status, 200);
  assert.ok((await call('GET', '/publicaciones')).text.includes('Nueva obra'));
});

test('el formulario valida, filtra robots y limita los envíos', async () => {
  const send = (x) => call('POST', '/api/contacto', { body: { nombre: 'Ana', email: 'ana@correo.com', mensaje: 'Hola', web: '', ms: 5000, ...x } });
  assert.equal((await send({ email: 'mal' })).status, 400);
  assert.equal((await send({ web: 'spam' })).status, 200);
  assert.equal((await send({ ms: 100 })).status, 200);
  assert.equal(app.store.requests.length, 0);
  for (let i = 0; i < 5; i += 1) assert.equal((await send({})).status, 200);
  assert.equal((await send({})).status, 429);
  assert.equal(app.store.requests.length, 5);
  const { id } = app.store.requests[0];
  const r = await call('PATCH', `/api/requests/${id}`, { cookie: admin, body: { status: 'contactada', notes: 'Llamar', followUp: '2026-02-01' } });
  assert.equal(r.json.request.status, 'contactada');
  assert.equal((await call('PATCH', `/api/requests/${id}`, { cookie: admin, body: { status: 'otra' } })).status, 400);
  assert.equal((await call('PATCH', `/api/requests/${id}`, { cookie: editor, body: { notes: 'x' } })).status, 403);
});

test('tipografía y posición: solo valores válidos, y la web los aplica', async () => {
  const upload = (raw, name = 'Mi Letra') => call('POST', `/api/fonts?name=${encodeURIComponent(name)}&weight=700`, { cookie: editor, raw });
  const file = fs.readFileSync(path.join(root, 'public/fonts/italiana-400.woff2'));
  assert.equal((await call('POST', '/api/fonts?name=x', { raw: file })).status, 401);
  assert.equal((await upload(Buffer.from('<script>'))).status, 415);
  assert.equal((await upload(file, 'a"}b')).status, 400);
  assert.equal((await upload(file, 'lora')).status, 409);
  const { font } = (await upload(file)).json;
  assert.equal((await call('GET', `/fonts/${font.faces[0].file}`)).headers.get('content-type'), 'font/woff2');

  const set = (path, value) => edit([{ path, prev: null, value }]);
  for (const [p, v] of [['style.roles.jost', 'nada'], ['style.roles.otro', 'lora'], ['style.items.home.nada', { x: 10 }], ['style.items.home.quote', { x: 9999 }],
    ['style.items.home.quote', { align: 'left;color:red' }], ['style.items.style.items.home.quote', { x: 10 }], ['style.items.home.hero', { x: 10 }], ['style.__proto__.x', true]]) {
    assert.equal((await set(p, v)).status, 400, p);
  }
  assert.ok(!(await call('GET', '/')).text.includes('--jost:"arm'));
  assert.equal((await set('style.roles.jost', 'lora')).status, 200);
  assert.equal((await set('style.items.home.quote', { font: font.id, align: 'left', x: -40 })).status, 200);
  assert.equal((await set('style.flip.about', true)).status, 200);
  const { text } = await call('GET', '/');
  assert.ok(text.includes(':root{--jost:"arm-lora"}') && text.includes(`/fonts/${font.faces[0].file}`) && text.includes('class="about flip"'));
  assert.ok(text.includes(`<p class="t quote mv" style="font-family:&#39;arm-${font.id}&#39;,sans-serif;text-align:left;--x:-40px;--y:0px">`));
  assert.equal((await call('DELETE', `/api/fonts/${font.id}`, { cookie: editor })).status, 409);
  assert.equal((await edit([{ path: 'style.items.home.quote', prev: { x: -40, font: font.id, align: 'left' }, value: null }])).status, 200);
  assert.equal((await call('DELETE', `/api/fonts/${font.id}`, { cookie: editor })).status, 200);
});

test('los ajustes rechazan direcciones que no son de Apps Script', async () => {
  assert.equal((await call('PATCH', '/api/settings', { cookie: admin, body: { sheetsUrl: 'http://localhost/x' } })).status, 400);
});

test('la copia es un tar legible, sin contraseñas', async () => {
  const res = await fetch(`${base}/api/backup`, { headers: { Cookie: admin } });
  const data = Buffer.from(await res.arrayBuffer());
  const names = [];
  for (let at = 0; data[at]; ) {
    names.push(data.toString('utf8', at, at + 100).replace(/\0.*/s, ''));
    at += 512 + Math.ceil(parseInt(data.toString('utf8', at + 124, at + 135), 8) / 512) * 512;
  }
  assert.ok(names.includes('content.json') && names.includes(`media/${photo}-512.jpg`));
  assert.ok(!names.some((n) => /users|sessions/.test(n)));
});

test('no se sale de la carpeta pública y las páginas originales responden', async () => {
  for (const u of ['/..%2f..%2fpackage.json', '/media/..%2f..%2fserver.js', '/%E0%A4%A', '/panel/../server.js']) assert.equal((await call('GET', u)).status, 404, u);
  for (const p of app.store.content.projects.filter((x) => !x.hidden)) assert.equal((await call('GET', encodeURI(p.path))).status, 200, p.path);
});

test('cambiar la contraseña cierra las otras sesiones y borrar un usuario lo expulsa', async () => {
  const other = (await call('POST', '/api/login', { body: { username: 'laura', password: PASS } })).cookie;
  assert.equal((await call('POST', '/api/password', { cookie: other, body: { current: PASS, password: 'otra-clave-larga' } })).status, 200);
  assert.equal((await call('GET', '/api/content', { cookie: editor })).status, 401);
  assert.equal((await call('GET', '/api/content', { cookie: other })).status, 200);
  const { users } = (await call('GET', '/api/users', { cookie: admin })).json;
  assert.equal((await call('DELETE', `/api/users/${users.find((u) => u.username === 'laura').id}`, { cookie: admin })).status, 200);
  assert.equal((await call('GET', '/api/content', { cookie: other })).status, 401);
  const me = users.find((u) => u.username === 'admin').id;
  assert.equal((await call('PATCH', `/api/users/${me}`, { cookie: admin, body: { role: 'editor' } })).status, 400);
});

test('demasiados intentos fallidos bloquean la entrada', async () => {
  for (let i = 0; i < 8; i += 1) await call('POST', '/api/login', { body: { username: 'admin', password: 'x' } });
  assert.equal((await call('POST', '/api/login', { body: { username: 'admin', password: PASS } })).status, 429);
});
