import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Store } from './store.js';
import { Auth, checkPassword, cookie, hashPassword, normalizeUser, publicUser } from './auth.js';
import { ContentError, applyChanges, createPost, createProject, fontInUse, moveProject, removeItem, slugify } from './content.js';
import { createRenderer, projectPath, postPath } from './render.js';
import { fromGoogle, sniffFont } from './fonts.js';
import { notify } from './notify.js';
import { tarEnd, tarHeader, tarPadding } from './tar.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8',
};
const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'self'",
};
const STATUSES = ['nueva', 'contactada', 'en curso', 'cerrada'];
const MB = 1024 * 1024;

export function createApp({ dataDir, seedDir, publicDir, trustProxy = false, siteUrl = '' }) {
  const store = new Store(dataDir, seedDir);
  const auth = new Auth(store);
  const version = crypto.createHash('sha1')
    .update(['site.css', 'look.js', 'site.js', 'editor.js', 'editor.css', 'panel/common.js', 'panel/panel.js', 'panel/panel.css', 'panel/ui.css'].map((f) => fs.readFileSync(path.join(publicDir, f))).join(''))
    .digest('hex').slice(0, 8);
  const contactHits = new Map();

  const fail = (status, message) => { throw new ContentError(message, status); };
  const clientIp = (req) => (trustProxy && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress;
  const isSecure = (req) => req.socket.encrypted || (trustProxy && req.headers['x-forwarded-proto'] === 'https');
  const originOf = (req) => siteUrl || `${isSecure(req) ? 'https' : 'http'}://${/^[\w.:[\]-]+$/.test(req.headers.host ?? '') ? req.headers.host : 'localhost'}`;
  const tokenOf = (req) => /(?:^|;\s*)arm_session=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];

  async function body(req, max) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > max) fail(413, 'El archivo es demasiado grande.');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
  async function json(req, max = 2 * MB) {
    try {
      const v = JSON.parse((await body(req, max)).toString('utf8'));
      if (v && typeof v === 'object') return v;
    } catch (err) {
      if (err instanceof ContentError) throw err;
    }
    return fail(400, 'La petición no es válida.');
  }
  const send = (res, status, data, headers = {}) => {
    res.writeHead(status, { ...SECURITY, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
    res.end(JSON.stringify(data));
  };
  const html = (res, status, text) => {
    res.writeHead(status, { ...SECURITY, 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-cache' });
    res.end(text);
  };

  function sendFile(req, res, file, cache) {
    let stat;
    try {
      stat = fs.statSync(file);
    } catch {
      return false;
    }
    if (!stat.isFile()) return false;
    const etag = `"${stat.size.toString(36)}-${Math.floor(stat.mtimeMs).toString(36)}"`;
    const headers = { ...SECURITY, 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': cache, ETag: etag };
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers);
      res.end();
    } else {
      res.writeHead(200, { ...headers, 'Content-Length': stat.size });
      if (req.method === 'HEAD') res.end();
      else fs.createReadStream(file).pipe(res);
    }
    return true;
  }

  const checkNewPassword = (p) => {
    if (typeof p !== 'string' || p.length < 10) fail(400, 'La contraseña debe tener al menos 10 caracteres.');
    if (p.length > 200) fail(400, 'La contraseña es demasiado larga.');
    return p;
  };
  async function newUser(input, role) {
    const username = normalizeUser(input.username);
    if (!/^[\p{L}\p{N}._@-]{3,60}$/u.test(username)) fail(400, 'El usuario necesita al menos 3 letras o números, sin espacios.');
    if (store.users.some((u) => u.username === username)) fail(409, 'Ya existe ese usuario. Elige otro.');
    const password = await hashPassword(checkNewPassword(input.password));
    const user = { id: crypto.randomUUID(), name: String(input.name ?? '').trim().slice(0, 80) || username, username, password, role, seesRequests: Boolean(input.seesRequests) };
    if (store.users.some((u) => u.username === username)) fail(409, 'Ya existe ese usuario. Elige otro.');
    return user;
  }

  /** Comprueba los primeros bytes: el nombre y el tipo que declara el navegador no son de fiar. */
  const sniff = (b) => {
    if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
    if (b.subarray(0, 8).toString('latin1') === '\x89PNG\r\n\x1a\n') return 'png';
    return null;
  };

  async function upload(req, url) {
    const nums = (k) => (url.searchParams.get(k) ?? '').split(',').map(Number);
    const [w] = nums('w');
    const [h] = nums('h');
    const sizes = nums('sizes');
    const lengths = nums('lengths');
    const ok = (n, max) => Number.isInteger(n) && n > 0 && n <= max;
    if (!ok(w, 20000) || !ok(h, 20000) || !sizes.length || sizes.length > 4 || sizes.length !== lengths.length ||
      !sizes.every((s, i) => ok(s, 4096) && (i === 0 || s > sizes[i - 1])) || !lengths.every((l) => ok(l, 20 * MB))) {
      fail(400, 'No se ha podido leer la foto.');
    }
    const data = await body(req, 40 * MB);
    if (lengths.reduce((a, b) => a + b, 0) !== data.length) fail(400, 'La foto ha llegado incompleta. Vuelve a subirla.');
    const parts = [];
    let at = 0;
    for (const l of lengths) {
      parts.push(data.subarray(at, at + l));
      at += l;
    }
    const exts = new Set(parts.map(sniff));
    const [ext] = exts;
    if (exts.size !== 1 || !ext) fail(415, 'Ese archivo no es una foto JPG, PNG o WebP.');
    const id = `u${crypto.randomBytes(8).toString('hex')}`;
    parts.forEach((p, i) => fs.writeFileSync(path.join(store.mediaDir, `${id}-${sizes[i]}.${ext}`), p));
    store.media[id] = { w, h, sizes, ext, date: new Date().toISOString() };
    store.save('media');
    return { id, media: store.media[id] };
  }

  function addFaces(name, files) {
    const taken = Object.values(store.fonts).find((f) => f.name.toLowerCase() === name.toLowerCase());
    if (taken && !taken.custom) fail(409, `«${taken.name}» ya está en la lista.`);
    const id = taken?.id ?? `${slugify(name).normalize('NFD').replace(/[^a-z0-9-]/g, '') || 'fuente'}-${crypto.randomBytes(3).toString('hex')}`;
    const faces = files.map(({ data, ext, weight, style }) => {
      const file = `${id}-${crypto.randomBytes(3).toString('hex')}.${ext}`;
      fs.writeFileSync(path.join(store.fontsDir, file), data);
      return { file, weight, style };
    });
    const same = (a, b) => a.weight === b.weight && a.style === b.style;
    store.fonts[id] = { id, name, custom: true, faces: [...(taken?.faces ?? []).filter((f) => !faces.some((x) => same(f, x))), ...faces] };
    store.save('fonts');
    return store.fonts[id];
  }

  async function fontsApi(req, res, url) {
    if (req.method === 'POST' && url.pathname === '/api/fonts') {
      const q = url.searchParams;
      const name = (q.get('name') ?? '').trim();
      const weight = q.get('weight') ?? '400';
      if (!/^[\p{L}\p{N} ._-]{1,60}$/u.test(name)) fail(400, 'Ponle un nombre a la tipografía, solo con letras y números.');
      if (!/^[1-9]00( [1-9]00)?$/.test(weight)) fail(400, 'El grosor no es válido.');
      const data = await body(req, 5 * MB);
      const ext = sniffFont(data);
      if (!ext) fail(415, 'Ese archivo no es una tipografía WOFF2, WOFF, TTF u OTF.');
      return send(res, 200, { font: addFaces(name, [{ data, ext, weight, style: q.get('style') === 'italic' ? 'italic' : 'normal' }]) });
    }
    if (req.method === 'POST' && url.pathname === '/api/fonts/google') {
      const name = String((await json(req)).name ?? '').trim().replace(/\s+/g, ' ');
      const files = await fromGoogle(name);
      return send(res, 200, { font: addFaces(name, files.map((f) => ({ ...f, ext: 'woff2' }))) });
    }
    const font = Object.values(store.fonts).find((f) => f.custom && url.pathname === `/api/fonts/${f.id}`);
    if (font && req.method === 'DELETE') {
      if (fontInUse(store.content, font.id)) fail(409, 'Esa tipografía se está usando en la web. Cámbiala antes de borrarla.');
      delete store.fonts[font.id];
      store.save('fonts');
      return send(res, 200, { ok: true });
    }
    return fail(404, 'No encontrado.');
  }

  async function contact(req, res) {
    const ip = clientIp(req);
    const now = Date.now();
    if (contactHits.size > 5000) contactHits.clear();
    const hits = (contactHits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
    if (hits.length >= 5) fail(429, 'Has enviado varios mensajes seguidos. Espera unos minutos o escríbenos por WhatsApp.');
    const raw = (await body(req, 64 * 1024)).toString('utf8');
    const isJson = (req.headers['content-type'] ?? '').includes('json');
    let input;
    try {
      input = isJson ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw));
    } catch {
      fail(400, 'La petición no es válida.');
    }
    const clean = (v, max) => String(v ?? '').trim().slice(0, max);
    const request = {
      id: crypto.randomUUID(), date: new Date().toISOString(), name: clean(input?.nombre, 120), email: clean(input?.email, 200),
      message: clean(input?.mensaje, 5000), status: 'nueva', notes: '', followUp: '',
    };
    if (!request.name || !request.message) fail(400, 'Rellena tu nombre y tu mensaje.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(request.email)) fail(400, 'Revisa el email.');
    // A los robots se les responde igual, pero no se guarda nada.
    const bot = Boolean(input.web) || (isJson && Number(input.ms) < 1500);
    if (!bot) {
      contactHits.set(ip, [...hits, now]);
      store.requests.unshift(request);
      store.save('requests');
      notify(request, store.settings).then((errors) => {
        if (!errors.length) return;
        console.error('Aviso de solicitud no enviado:', errors.join(', '));
        request.notifyError = true;
        store.save('requests');
      });
    }
    if (isJson) return send(res, 200, { ok: true });
    res.writeHead(303, { Location: '/#contacto' });
    return res.end();
  }

  async function api(req, res, url) {
    const route = `${req.method} ${url.pathname}`;
    if (route === 'POST /api/contacto') return contact(req, res);

    if (req.method !== 'GET') {
      // Solo nuestras páginas pueden poner esta cabecera, así otro sitio no puede actuar con la sesión abierta.
      const from = req.headers.origin;
      if (req.headers['x-arm'] !== '1' || (from && URL.parse(from)?.host !== req.headers.host)) fail(403, 'Petición no permitida.');
    }
    const secure = isSecure(req);
    const token = tokenOf(req);
    const user = auth.userFor(token);

    if (route === 'GET /api/me') return send(res, 200, { user: user && publicUser(user), needsSetup: auth.needsSetup() });
    if (route === 'POST /api/setup') {
      const input = await json(req);
      const key = `setup:${clientIp(req)}`;
      if (auth.blocked(key)) fail(429, 'Demasiados intentos. Espera 15 minutos.');
      if (!auth.needsSetup()) fail(403, 'El panel ya tiene administrador.');
      const a = crypto.createHash('sha256').update(String(input.code ?? '').trim()).digest();
      if (!crypto.timingSafeEqual(a, crypto.createHash('sha256').update(auth.setupCode).digest())) {
        auth.fail(key);
        fail(403, 'El código de instalación no es correcto.');
      }
      const admin = await newUser(input, 'admin');
      if (!auth.needsSetup()) fail(403, 'El panel ya tiene administrador.');
      store.users.push(admin);
      store.save('users');
      return send(res, 200, { user: publicUser(admin) }, { 'Set-Cookie': cookie(auth.createSession(admin.id), secure) });
    }
    if (route === 'POST /api/login') {
      const input = await json(req);
      const r = await auth.login(input.username, input.password, clientIp(req));
      if (r.error === 'blocked') fail(429, 'Demasiados intentos. Espera 15 minutos y vuelve a probar.');
      if (r.error) fail(401, 'El usuario o la contraseña no coinciden.');
      return send(res, 200, { user: publicUser(r.user) }, { 'Set-Cookie': cookie(r.token, secure) });
    }
    if (!user) fail(401, 'Tu sesión ha terminado. Vuelve a entrar.');
    if (route === 'POST /api/logout') {
      auth.logout(token);
      return send(res, 200, { ok: true }, { 'Set-Cookie': cookie('', secure) });
    }
    if (route === 'POST /api/password') {
      const input = await json(req);
      if (!(await checkPassword(String(input.current ?? ''), user.password))) fail(403, 'La contraseña actual no es correcta.');
      user.password = await hashPassword(checkNewPassword(input.password));
      store.save('users');
      auth.dropSessions(user.id, token);
      return send(res, 200, { ok: true });
    }

    // Contenido: todos los usuarios
    if (route === 'GET /api/content') return send(res, 200, { content: store.content, media: store.media, showPosts: store.settings.showPosts });
    if (url.pathname.startsWith('/api/fonts')) return fontsApi(req, res, url);
    if (route === 'POST /api/changes') {
      const { changes } = await json(req, 4 * MB);
      const next = applyChanges(store.content, store.media, changes, store.fonts);
      store.saveContent(next, user.name, `${changes.length} ${changes.length === 1 ? 'cambio' : 'cambios'} en la web`);
      return send(res, 200, { content: store.content });
    }
    if (route === 'POST /api/media') return send(res, 200, await upload(req, url));
    const item = /^\/api\/(projects|posts)(?:\/([\w-]+)(\/move)?)?$/.exec(url.pathname);
    if (item) {
      const [, kind, id, move] = item;
      const noun = kind === 'projects' ? 'proyecto' : 'publicación';
      if (req.method === 'POST' && !id) {
        const input = await json(req);
        const r = (kind === 'projects' ? createProject : createPost)(store.content, store.media, input);
        store.saveContent(r.next, user.name, `Crear ${noun}: ${r.item.title}`);
        return send(res, 200, { item: r.item, path: kind === 'projects' ? projectPath(r.item) : postPath(r.item) });
      }
      if (req.method === 'POST' && kind === 'projects' && move) {
        const { dir } = await json(req);
        const r = moveProject(store.content, id, Number(dir));
        if (r.next !== store.content) store.saveContent(r.next, user.name, `Ordenar proyecto: ${r.item.title}`);
        return send(res, 200, { ok: true });
      }
      if (req.method === 'DELETE' && id && !move) {
        const r = removeItem(store.content, kind, id);
        store.saveContent(r.next, user.name, `Borrar ${noun}: ${r.item.title}`);
        return send(res, 200, { ok: true });
      }
    }

    // Solicitudes: administradores y quien tenga el permiso
    if (url.pathname.startsWith('/api/requests')) {
      if (!publicUser(user).seesRequests) fail(403, 'No tienes permiso para ver las solicitudes.');
      if (route === 'GET /api/requests') return send(res, 200, { requests: store.requests, statuses: STATUSES });
      const r = store.requests.find((x) => url.pathname === `/api/requests/${x.id}`);
      if (!r) fail(404, 'Esa solicitud ya no existe.');
      if (req.method === 'PATCH') {
        const input = await json(req);
        if (input.status !== undefined) {
          if (!STATUSES.includes(input.status)) fail(400, 'Estado no válido.');
          r.status = input.status;
        }
        if (input.notes !== undefined) r.notes = String(input.notes).slice(0, 5000);
        if (input.followUp !== undefined) {
          if (input.followUp && !/^\d{4}-\d{2}-\d{2}$/.test(input.followUp)) fail(400, 'La fecha no es válida.');
          r.followUp = input.followUp;
        }
        store.save('requests');
        return send(res, 200, { request: r });
      }
      if (req.method === 'DELETE') {
        store.requests = store.requests.filter((x) => x !== r);
        store.save('requests');
        return send(res, 200, { ok: true });
      }
    }

    // Solo administradores
    if (user.role !== 'admin') fail(403, 'Solo un administrador puede hacer esto.');
    if (route === 'GET /api/users') return send(res, 200, { users: store.users.map(publicUser) });
    if (route === 'POST /api/users') {
      const input = await json(req);
      const u = await newUser(input, input.role === 'admin' ? 'admin' : 'editor');
      store.users.push(u);
      store.save('users');
      return send(res, 200, { user: publicUser(u) });
    }
    const target = store.users.find((u) => url.pathname === `/api/users/${u.id}`);
    if (target && req.method === 'PATCH') {
      const input = await json(req);
      const lastAdmin = target.role === 'admin' && store.users.filter((u) => u.role === 'admin').length === 1;
      if (input.role && input.role !== 'admin' && lastAdmin) fail(400, 'Tiene que quedar al menos un administrador.');
      if (input.password) {
        target.password = await hashPassword(checkNewPassword(input.password));
        auth.dropSessions(target.id, target.id === user.id ? token : undefined);
      }
      if (input.name) target.name = String(input.name).trim().slice(0, 80) || target.name;
      if (input.role) target.role = input.role === 'admin' ? 'admin' : 'editor';
      if (input.seesRequests !== undefined) target.seesRequests = Boolean(input.seesRequests);
      store.save('users');
      return send(res, 200, { user: publicUser(target) });
    }
    if (target && req.method === 'DELETE') {
      if (target.id === user.id) fail(400, 'No puedes borrar tu propio usuario.');
      store.users = store.users.filter((u) => u !== target);
      store.save('users');
      auth.dropSessions(target.id);
      return send(res, 200, { ok: true });
    }
    const settingsOut = () => ({ settings: store.settings, mailReady: Boolean(process.env.RESEND_API_KEY) });
    if (route === 'GET /api/settings') return send(res, 200, settingsOut());
    if (route === 'PATCH /api/settings') {
      const input = await json(req);
      const s = { ...store.settings };
      for (const k of ['showWhatsapp', 'showPosts']) if (input[k] !== undefined) s[k] = Boolean(input[k]);
      if (input.whatsapp !== undefined) {
        s.whatsapp = String(input.whatsapp).replace(/\D/g, '');
        if (s.whatsapp.length < 8 || s.whatsapp.length > 15) fail(400, 'Escribe el teléfono con prefijo, por ejemplo 34 633 311 337.');
      }
      if (input.notifyEmail !== undefined) {
        s.notifyEmail = String(input.notifyEmail).trim();
        if (s.notifyEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.notifyEmail)) fail(400, 'Revisa el email.');
      }
      if (input.sheetsUrl !== undefined) {
        s.sheetsUrl = String(input.sheetsUrl).trim();
        if (s.sheetsUrl && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(s.sheetsUrl)) fail(400, 'La dirección debe ser la de una aplicación web de Apps Script y acabar en /exec.');
      }
      store.settings = s;
      store.save('settings');
      return send(res, 200, settingsOut());
    }
    if (route === 'GET /api/versions') return send(res, 200, { versions: store.listVersions() });
    const restore = /^\/api\/versions\/([\w-]+)\/restore$/.exec(url.pathname);
    if (restore && req.method === 'POST') {
      const v = store.getVersion(restore[1]);
      if (!v) fail(404, 'Esa versión ya no está disponible.');
      store.saveContent(v.content, user.name, 'Recuperar una versión anterior');
      return send(res, 200, { ok: true });
    }
    if (route === 'GET /api/backup') return backup(res);
    return fail(404, 'No encontrado.');
  }

  async function backup(res) {
    const day = new Date().toISOString().slice(0, 10);
    res.writeHead(200, { ...SECURITY, 'Content-Type': 'application/x-tar', 'Content-Disposition': `attachment; filename="copia-arm-studio-${day}.tar"`, 'Cache-Control': 'no-store' });
    const write = (chunk) => new Promise((resolve) => (res.write(chunk) ? resolve() : res.once('drain', resolve)));
    const add = async (name, data) => {
      await write(tarHeader(name, data.length));
      await write(data);
      await write(tarPadding(data.length));
    };
    const uploaded = Object.fromEntries(Object.entries(store.media).filter(([, m]) => m.date));
    for (const [name, data] of Object.entries({ content: store.content, media: uploaded, fonts: Object.fromEntries(Object.entries(store.fonts).filter(([, f]) => f.custom)), requests: store.requests, settings: store.settings })) {
      await add(`${name}.json`, Buffer.from(JSON.stringify(data, null, 1)));
    }
    for (const [folder, dir] of [['media', store.mediaDir], ['fonts', store.fontsDir]]) {
      for (const f of fs.readdirSync(dir)) {
        if (res.destroyed) return;
        await add(`${folder}/${f}`, await fs.promises.readFile(path.join(dir, f)));
      }
    }
    res.end(tarEnd());
  }

  function publicPage(req, res, url) {
    const user = auth.userFor(tokenOf(req));
    const wantsEdit = url.searchParams.has('editar');
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname).normalize('NFC');
    } catch {
      pathname = '/404';
    }
    if (wantsEdit && !user) {
      res.writeHead(302, { Location: `/panel?volver=${encodeURIComponent(url.pathname)}`, 'Cache-Control': 'no-store' });
      return res.end();
    }
    if (pathname.length > 1 && pathname.endsWith('/')) {
      res.writeHead(301, { Location: encodeURI(pathname.replace(/^\/+|\/+$/g, '').replace(/^/, '/')) + url.search });
      return res.end();
    }
    const edit = wantsEdit && Boolean(user);
    const { content, media, settings } = store;
    const r = createRenderer({ content, media, fonts: store.fonts, settings, edit, user: edit ? publicUser(user) : null, origin: originOf(req), version });
    if (pathname === '/') return html(res, 200, r.homePage());
    if (pathname === '/proyectos') return html(res, 200, r.listing());
    const project = content.projects.find((p) => projectPath(p) === pathname && r.visible(p));
    if (project) return html(res, 200, r.projectPage(project));
    if (settings.showPosts || edit) {
      if (pathname === '/publicaciones') return html(res, 200, r.postsPage());
      const post = content.posts.find((p) => postPath(p) === pathname && r.visible(p));
      if (post) return html(res, 200, r.postPage(post));
    }
    return html(res, 404, r.notFound());
  }

  const sitemap = (req, res) => {
    const { content, settings } = store;
    const paths = ['/', '/proyectos', ...content.projects.filter((p) => !p.hidden).map(projectPath),
      ...(settings.showPosts ? ['/publicaciones', ...content.posts.filter((p) => !p.hidden).map(postPath)] : [])];
    res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8' });
    res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((p) => `<url><loc>${originOf(req)}${encodeURI(p)}</loc></url>`).join('\n')}\n</urlset>`);
  };

  async function handle(req, res) {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Método no permitido.' });
      if (url.pathname === '/panel') return html(res, 200, fs.readFileSync(path.join(publicDir, 'panel/index.html'), 'utf8').replaceAll('__V__', version));
      if (url.pathname === '/sitemap.xml') return sitemap(req, res);
      if (url.pathname === '/robots.txt') {
        res.writeHead(200, { 'Content-Type': TYPES['.txt'] });
        return res.end(`User-agent: *\nAllow: /\nDisallow: /panel\nDisallow: /api/\n\nSitemap: ${originOf(req)}/sitemap.xml\n`);
      }
      const media = /^\/media\/([\w-]+\.(?:webp|jpg|png))$/.exec(url.pathname);
      if (media) {
        const forever = 'public, max-age=31536000, immutable';
        if (sendFile(req, res, path.join(store.mediaDir, media[1]), forever) || sendFile(req, res, path.join(publicDir, 'media', media[1]), forever)) return undefined;
        return send(res, 404, { error: 'No encontrado.' });
      }
      const own = /^\/fonts\/([\w-]+\.(?:woff2?|ttf|otf))$/.exec(url.pathname);
      if (own && sendFile(req, res, path.join(store.fontsDir, own[1]), 'public, max-age=31536000, immutable')) return undefined;
      if (/^\/(?:(?:fonts|panel)\/)?[\w-]+\.(?:css|js|woff2)$/.test(url.pathname)) {
        const cache = url.searchParams.has('v') || url.pathname.endsWith('.woff2') ? 'public, max-age=31536000, immutable' : 'no-cache';
        if (sendFile(req, res, path.join(publicDir, url.pathname), cache)) return undefined;
      }
      return publicPage(req, res, url);
    } catch (err) {
      if (!(err instanceof ContentError)) console.error(err);
      if (res.headersSent) return res.destroy();
      return send(res, err instanceof ContentError ? err.status : 500, { error: err instanceof ContentError ? err.message : 'Algo ha fallado. Inténtalo de nuevo.' });
    }
  }
  return { handle, store, auth };
}
