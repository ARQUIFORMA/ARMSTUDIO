// Parte privada de la web: usuarios, permisos, solicitudes y guardado. Se ejecuta en la cuenta de Google del estudio.
// Los datos viven en la hoja a la que está unido este código; las páginas ya terminadas se envían a GitHub.

const PROPS = PropertiesService.getScriptProperties();
const DAY = 24 * 60 * 60 * 1000;
const STATUSES = ['nueva', 'contactada', 'en curso', 'cerrada'];
const MAX_VERSIONS = 60;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const fail = (status, message) => { throw new ContentError(message, status); };
const readProp = (key, fallback) => JSON.parse(PROPS.getProperty(key) || JSON.stringify(fallback));
const writeProp = (key, value) => PROPS.setProperty(key, JSON.stringify(value));
const randomId = () => Utilities.getUuid().replace(/-/g, '');
const sha = (s) => Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
  .map((b) => ((b + 256) % 256).toString(16).padStart(2, '0')).join('');

/** Las escrituras van de una en una: dos personas guardando a la vez no se pisan. */
function locked(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) fail(503, 'Otra persona está guardando ahora mismo. Espera unos segundos y vuelve a intentarlo.');
  try {
    return fn();
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

// Hoja de cálculo ------------------------------------------------------------
// Una celda admite 50 000 caracteres: los textos largos se reparten en varias. La barra inicial evita que se lean como fórmula o número.
const CELL = 45000;
const pack = (value) => (JSON.stringify(value).match(new RegExp(`[^]{1,${CELL}}`, 'g')) || []).map((s) => `|${s}`);
const unpack = (cells) => JSON.parse(cells.filter((c) => c !== '').map((c) => String(c).slice(1)).join(''));

function sheet(name, header, hidden) {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  let s = book.getSheetByName(name);
  if (!s) {
    s = book.insertSheet(name);
    if (header) s.appendRow(header);
    if (hidden) s.hideSheet();
  }
  return s;
}
const rowsOf = (s) => (s.getLastRow() > 0 ? s.getRange(1, 1, s.getLastRow(), s.getLastColumn()).getValues() : []);
const writeRow = (s, row, cells) => {
  const width = Math.max(cells.length, row <= s.getLastRow() ? s.getLastColumn() : 0);
  if (width > s.getMaxColumns()) s.insertColumnsAfter(s.getMaxColumns(), width - s.getMaxColumns());
  s.getRange(row, 1, 1, width).setValues([cells.concat(Array(width - cells.length).fill(''))]);
};

const dataSheet = () => sheet('Datos (no tocar)', null, true);
const DEFAULTS = { content: null, media: {}, fonts: {}, settings: null, pending: {} };
function load() {
  const state = { ...DEFAULTS };
  for (const [key, ...cells] of rowsOf(dataSheet())) if (key) state[key] = unpack(cells);
  if (!state.content) fail(503, 'La web todavía no está instalada. En la hoja de Google, abre el menú ARM Studio y pulsa Instalar.');
  return state;
}
function store(values) {
  const s = dataSheet();
  const keys = rowsOf(s).map((r) => r[0]);
  for (const [key, value] of Object.entries(values)) {
    if (!keys.includes(key)) keys.push(key);
    writeRow(s, keys.indexOf(key) + 1, [key, ...pack(value)]);
  }
}

const versionSheet = () => sheet('Versiones (no tocar)', ['Id', 'Fecha', 'Quién', 'Cambio', 'Contenido'], true);
function keepVersion(content, who, summary) {
  const s = versionSheet();
  writeRow(s, s.getLastRow() + 1, [`|${randomId()}`, `|${new Date().toISOString()}`, `|${who}`, `|${summary}`, ...pack(content)]);
  const extra = s.getLastRow() - 1 - MAX_VERSIONS;
  if (extra > 0) s.deleteRows(2, extra);
}

// GitHub ---------------------------------------------------------------------
const repo = () => PROPS.getProperty('REPO');
const branch = () => PROPS.getProperty('RAMA');
function request(method, path, payload) {
  return {
    url: `https://api.github.com/repos/${repo()}/${path}`, method, muteHttpExceptions: true, contentType: 'application/json',
    headers: { Authorization: `Bearer ${PROPS.getProperty('GITHUB')}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    ...(payload ? { payload: JSON.stringify(payload) } : {}),
  };
}
function result(response) {
  const code = response.getResponseCode();
  if (code < 300) return JSON.parse(response.getContentText());
  console.error('GitHub', code, response.getContentText().slice(0, 500));
  if (code === 401) fail(502, 'La clave de GitHub ha caducado o no es correcta. Crea otra y ponla en la hoja de Google: menú ARM Studio, Cambiar la clave de GitHub.');
  if (code === 403 || code === 404) fail(502, 'La clave de GitHub no tiene permiso para escribir en el repositorio.');
  const err = new ContentError('GitHub no ha aceptado el cambio. Espera un momento y vuelve a intentarlo.', 502);
  err.code = code;
  throw err;
}
const github = (method, path, payload) => { const { url, ...options } = request(method, path, payload); return result(UrlFetchApp.fetch(url, options)); };
const makeBlobs = (list) => (list.length ? UrlFetchApp.fetchAll(list.map((content) => request('post', 'git/blobs', { content, encoding: 'base64' }))).map((r) => result(r).sha) : []);

/** Un solo envío con todo: textos {ruta: contenido, o null para borrar} y archivos ya subidos {ruta: sha}. */
function commit(message, texts, blobs) {
  const file = { mode: '100644', type: 'blob' };
  const tree = [
    ...Object.entries(texts).map(([path, content]) => (content === null ? { path, ...file, sha: null } : { path, ...file, content })),
    ...Object.entries(blobs).map(([path, id]) => ({ path, ...file, sha: id })),
  ];
  if (!tree.length) return;
  for (let attempt = 1; ; attempt += 1) {
    const head = github('get', `git/ref/heads/${branch()}`).object.sha;
    const base = github('get', `git/commits/${head}`).tree.sha;
    const next = github('post', 'git/trees', { base_tree: base, tree }).sha;
    if (next === base) return;
    const made = github('post', 'git/commits', { message, tree: next, parents: [head] }).sha;
    try {
      github('patch', `git/refs/heads/${branch()}`, { sha: made });
      return;
    } catch (err) {
      // Alguien ha subido otra cosa entre medias: se vuelve a montar encima.
      if (err.code !== 422 || attempt === 3) throw err;
    }
  }
}

// Guardar y publicar -----------------------------------------------------------
const folder = (site) => site.replace(/^https:\/\/[^/]+/, '');
const pagesOf = (state) => createRenderer({
  ...state, edit: false, user: null, origin: state.settings.siteUrl, base: folder(state.settings.siteUrl), api: PROPS.getProperty('API'), version: VERSION,
}).files();
const configFile = (state) => `// Lo rellena la hoja de Google.\nexport const API = ${JSON.stringify(PROPS.getProperty('API'))};\nexport const BASE = ${JSON.stringify(folder(state.settings.siteUrl))};\nexport const RAW = ${JSON.stringify(`https://raw.githubusercontent.com/${repo()}/${branch()}`)};\n`;

/** Publica en GitHub solo lo que cambia y, si ha ido bien, lo guarda en la hoja. */
function save(state, changed, who, summary) {
  const waiting = Object.values(state.pending);
  const patch = waiting.length ? { ...changed, media: withPending(state).media } : changed;
  const next = { ...state, ...patch, pending: {} };
  const before = pagesOf(state);
  const after = pagesOf(next);
  const texts = {};
  for (const path of Object.keys(before)) if (!(path in after)) texts[path] = null;
  for (const [path, text] of Object.entries(after)) if (before[path] !== text) texts[path] = text;
  if (folder(state.settings.siteUrl) !== folder(next.settings.siteUrl)) texts['config.js'] = configFile(next);
  commit(`Web: ${summary}`, texts, Object.assign({}, ...waiting.map((p) => p.files)));
  if (patch.content) keepVersion(state.content, who, summary);
  store({ ...patch, ...(waiting.length ? { pending: {} } : {}) });
}
/** Las fotos recién subidas ya cuentan como parte de la biblioteca al guardar. */
function withPending(state) {
  const media = Object.fromEntries(Object.entries(state.pending).map(([id, p]) => [id, p.media]));
  return Object.keys(media).length ? { ...state, media: { ...state.media, ...media } } : state;
}

// Usuarios y sesiones -------------------------------------------------------------
const SESSION = 14 * DAY;
const users = () => readProp('USUARIOS', []);
const publicUser = (u) => ({ id: u.id, name: u.name, username: u.username, role: u.role, seesRequests: u.role === 'admin' || Boolean(u.seesRequests) });
const cleanName = (s) => String(s ?? '').trim().toLowerCase();

const tries = (key) => Number(CacheService.getScriptCache().get(`fallos:${key}`) || 0);
const miss = (key) => CacheService.getScriptCache().put(`fallos:${key}`, String(tries(key) + 1), 15 * 60);

// El navegador ya manda una clave derivada con 600 000 vueltas; aquí se guarda solo su huella.
function lock(secret) {
  if (!/^[0-9a-f]{64}$/.test(secret ?? '')) fail(400, 'La contraseña no es válida.');
  const salt = randomId();
  return `${salt}:${sha(salt + secret)}`;
}
const opens = (secret, stored) => { const [salt, key] = stored.split(':'); return sha(salt + String(secret)) === key; };

function openSession(id) {
  const token = randomId() + randomId();
  const live = Object.entries(readProp('SESIONES', {})).filter(([, s]) => s.until > Date.now()).sort((a, b) => b[1].until - a[1].until).slice(0, 49);
  writeProp('SESIONES', { ...Object.fromEntries(live), [sha(token)]: { id, until: Date.now() + SESSION } });
  return token;
}
function closeSessions(match) {
  writeProp('SESIONES', Object.fromEntries(Object.entries(readProp('SESIONES', {})).filter(([key, s]) => !match(key, s))));
}
function userFor(token) {
  if (!token) return null;
  const s = readProp('SESIONES', {})[sha(String(token))];
  return (s && s.until > Date.now() && users().find((u) => u.id === s.id)) || null;
}
function newUser(input, role) {
  const username = cleanName(input.username);
  if (!/^[\p{L}\p{N}._@-]{3,60}$/u.test(username)) fail(400, 'El usuario necesita al menos 3 letras o números, sin espacios.');
  const all = users();
  if (all.some((u) => u.username === username)) fail(409, 'Ya existe ese usuario. Elige otro.');
  if (all.length >= 25) fail(400, 'Hay demasiados usuarios. Borra alguno que ya no se use.');
  const user = { id: randomId().slice(0, 12), name: String(input.name ?? '').trim().slice(0, 80) || username, username, role, seesRequests: Boolean(input.seesRequests), lock: lock(input.secret) };
  writeProp('USUARIOS', [...all, user]);
  return user;
}

// Solicitudes del formulario ----------------------------------------------------------
const REQUEST = ['Fecha', 'Nombre', 'Email', 'Mensaje', 'Estado', 'Notas', 'Próximo seguimiento', 'Aviso', 'Id'];
const requestSheet = () => sheet('Solicitudes', REQUEST);
// El apóstrofo hace que Google lo trate siempre como texto, aunque empiece por «=».
const asText = (v) => (v === '' ? '' : `'${v}`);
const requestCells = (r) => [r.date, r.name, r.email, r.message, r.status, r.notes, r.followUp, r.notifyError ? 'No enviado' : '', r.id].map(asText);
function listRequests() {
  return requestSheet().getDataRange().getDisplayValues().slice(1).map((c, i) => ({
    row: i + 2, date: c[0], name: c[1], email: c[2], message: c[3], status: STATUSES.includes(c[4].trim().toLowerCase()) ? c[4].trim().toLowerCase() : 'nueva',
    notes: c[5], followUp: /^\d{4}-\d{2}-\d{2}$/.test(c[6]) ? c[6] : '', notifyError: Boolean(c[7]), id: c[8],
  })).filter((r) => r.id);
}
const requestOut = ({ row, ...r }) => r;
function contact(input) {
  const clean = (v, max) => String(v ?? '').trim().slice(0, max);
  const r = { id: randomId(), date: new Date().toISOString(), name: clean(input.nombre, 120), email: clean(input.email, 200), message: clean(input.mensaje, 5000), status: 'nueva', notes: '', followUp: '' };
  if (!r.name || !r.message) fail(400, 'Rellena tu nombre y tu mensaje.');
  if (!EMAIL.test(r.email)) fail(400, 'Revisa el email.');
  // A los robots se les responde igual, pero no se guarda nada.
  if (input.web || !(Number(input.ms) >= 1500)) return {};
  return locked(() => {
    const cache = CacheService.getScriptCache();
    const recent = Number(cache.get('mensajes') || 0);
    if (recent >= 20) fail(429, 'Estamos recibiendo muchos mensajes. Espera unos minutos o escríbenos por WhatsApp.');
    cache.put('mensajes', String(recent + 1), 10 * 60);
    const to = load().settings.notifyEmail;
    if (to) {
      try {
        MailApp.sendEmail({ to, replyTo: r.email, name: 'Web ARM Studio', subject: `Nueva solicitud de ${r.name.replace(/\s+/g, ' ')}`, body: `${r.name}\n${r.email}\n\n${r.message}` });
      } catch (err) {
        console.error('Aviso no enviado', err);
        r.notifyError = true;
      }
    }
    requestSheet().appendRow(requestCells(r));
    return {};
  });
}

// Fotos y tipografías ---------------------------------------------------------------
const MB = 1024 * 1024;
const decode = (data) => {
  try {
    return Utilities.base64Decode(data);
  } catch (err) {
    return fail(400, 'El archivo ha llegado dañado. Vuelve a subirlo.');
  }
};
const startOf = (bytes, n = 12) => bytes.slice(0, n).map((b) => String.fromCharCode((b + 256) % 256)).join('');
// El nombre y el tipo que declara el navegador no son de fiar: se miran los primeros bytes.
const photoType = (s) => (s.startsWith('RIFF') && s.slice(8) === 'WEBP' ? 'webp' : s.startsWith('\xff\xd8\xff') ? 'jpg' : s.startsWith('\x89PNG\r\n\x1a\n') ? 'png' : null);
const fontType = (s) => ({ wOF2: 'woff2', wOFF: 'woff', OTTO: 'otf', true: 'ttf', '\0\x01\0\0': 'ttf' })[s.slice(0, 4)] || null;

function upload(query, data) {
  const nums = (k) => (query[k] ?? '').split(',').map(Number);
  const ok = (n, max) => Number.isInteger(n) && n > 0 && n <= max;
  const [w] = nums('w');
  const [h] = nums('h');
  const sizes = nums('sizes');
  const lengths = nums('lengths');
  if (!ok(w, 20000) || !ok(h, 20000) || !sizes.length || sizes.length > 4 || sizes.length !== lengths.length ||
    !sizes.every((s, i) => ok(s, 4096) && (i === 0 || s > sizes[i - 1])) || !lengths.every((l) => ok(l, 20 * MB))) fail(400, 'No se ha podido leer la foto.');
  const bytes = decode(data);
  if (lengths.reduce((a, b) => a + b, 0) !== bytes.length) fail(400, 'La foto ha llegado incompleta. Vuelve a subirla.');
  let at = 0;
  const parts = lengths.map((l) => bytes.slice(at, at += l));
  const types = [...new Set(parts.map((p) => photoType(startOf(p))))];
  if (types.length !== 1 || !types[0]) fail(415, 'Ese archivo no es una foto JPG, PNG o WebP.');
  const [ext] = types;
  const id = `u${randomId().slice(0, 16)}`;
  const shas = makeBlobs(parts.map((p) => Utilities.base64Encode(p)));
  const media = { w, h, sizes, ext, date: new Date().toISOString() };
  // GitHub guarda la foto, pero no entra en la web hasta que alguien pulsa Guardar.
  return locked(() => {
    const fresh = Object.fromEntries(Object.entries(load().pending).filter(([, p]) => Date.now() - Date.parse(p.media.date) < 2 * DAY));
    store({ pending: { ...fresh, [id]: { media, files: Object.fromEntries(sizes.map((s, i) => [`media/${id}-${s}.${ext}`, shas[i]])) } } });
    return { id, media };
  });
}

function addFont(input) {
  const name = String(input.name ?? '').trim();
  if (!/^[\p{L}\p{N} ._-]{1,60}$/u.test(name)) fail(400, 'Ponle un nombre a la tipografía, solo con letras y números.');
  if (!Array.isArray(input.faces) || !input.faces.length || input.faces.length > 18) fail(400, 'Elige los archivos de la tipografía.');
  const files = input.faces.map((f) => {
    if (!/^[1-9]00( [1-9]00)?$/.test(f.weight)) fail(400, 'El grosor no es válido.');
    const bytes = decode(f.data);
    const ext = fontType(startOf(bytes));
    if (!ext) fail(415, 'Ese archivo no es una tipografía WOFF2, WOFF, TTF u OTF.');
    if (bytes.length > 5 * MB) fail(413, 'El archivo es demasiado grande.');
    return { ext, weight: f.weight, style: f.style === 'italic' ? 'italic' : 'normal' };
  });
  return locked(() => {
    const { fonts } = load();
    const old = Object.values(fonts).find((f) => f.name.toLowerCase() === name.toLowerCase());
    if (old && !old.custom) fail(409, `«${old.name}» ya está en la lista.`);
    const id = old ? old.id : `${slugify(name).normalize('NFD').replace(/[^a-z0-9-]/g, '') || 'fuente'}-${randomId().slice(0, 6)}`;
    const faces = files.map(({ ext, weight, style }) => ({ file: `${id}-${randomId().slice(0, 6)}.${ext}`, weight, style }));
    const shas = makeBlobs(input.faces.map((f) => f.data));
    commit(`Web: tipografía ${name}`, {}, Object.fromEntries(faces.map((f, i) => [`fonts/${f.file}`, shas[i]])));
    const kept = (old ? old.faces : []).filter((f) => !faces.some((x) => x.weight === f.weight && x.style === f.style));
    const font = { id, name, custom: true, faces: [...kept, ...faces] };
    store({ fonts: { ...fonts, [id]: font } });
    return { font };
  });
}

// Peticiones ------------------------------------------------------------------------
function route({ method, path, token, body, data }) {
  const [at, search = ''] = String(path).split('?');
  const input = body && typeof body === 'object' ? body : {};
  const is = (r) => `${method} ${at}` === r;
  const [kind, id, action] = at.split('/');

  if (is('POST contacto')) return contact(input);
  const user = userFor(token);
  if (is('GET me')) return { user: user && publicUser(user), needsSetup: !users().length };
  if (is('POST setup')) {
    if (tries('instalar') >= 8) fail(429, 'Demasiados intentos. Espera 15 minutos.');
    return locked(() => {
      const code = PROPS.getProperty('CODIGO');
      if (!code || String(input.code ?? '').trim().toLowerCase() !== code) {
        miss('instalar');
        fail(403, 'El código de instalación no es correcto.');
      }
      const admin = newUser(input, 'admin');
      PROPS.deleteProperty('CODIGO');
      return { user: publicUser(admin), token: openSession(admin.id) };
    });
  }
  if (is('POST login')) {
    const name = cleanName(input.username).slice(0, 60);
    if (tries(name) >= 8) fail(429, 'Demasiados intentos. Espera 15 minutos y vuelve a probar.');
    const found = users().find((u) => u.username === name);
    if (!found || !opens(input.secret, found.lock)) {
      miss(name);
      fail(401, 'El usuario o la contraseña no coinciden.');
    }
    return locked(() => ({ user: publicUser(found), token: openSession(found.id) }));
  }
  if (!user) fail(401, 'Tu sesión ha terminado. Vuelve a entrar.');
  if (is('POST logout')) return locked(() => { closeSessions((key) => key === sha(token)); return {}; });
  if (is('POST password')) {
    if (tries(user.username) >= 8) fail(429, 'Demasiados intentos. Espera 15 minutos y vuelve a probar.');
    if (!opens(input.current, user.lock)) {
      miss(user.username);
      fail(403, 'La contraseña actual no es correcta.');
    }
    return locked(() => {
      writeProp('USUARIOS', users().map((u) => (u.id === user.id ? { ...u, lock: lock(input.secret) } : u)));
      closeSessions((key, s) => s.id === user.id && key !== sha(token));
      return {};
    });
  }

  // Contenido: todos los usuarios
  if (is('GET content')) {
    const { content, media, fonts, settings } = load();
    const { notifyEmail, ...open } = settings;
    return { content, media, fonts, settings: open, showPosts: settings.showPosts, user: publicUser(user) };
  }
  if (is('POST changes')) {
    return locked(() => {
      const state = load();
      const full = withPending(state);
      const next = applyChanges(full.content, full.media, input.changes, full.fonts);
      save(full, { content: next }, user.name, `${input.changes.length} ${input.changes.length === 1 ? 'cambio' : 'cambios'} en la web`);
      return { content: next };
    });
  }
  if (is('POST media')) return upload(Object.fromEntries(search.split('&').map((p) => p.split('=').map(decodeURIComponent))), data);
  if (is('POST fonts')) return addFont(input);
  if (kind === 'fonts' && method === 'DELETE') {
    return locked(() => {
      const { content, fonts } = load();
      const font = Object.values(fonts).find((f) => f.custom && f.id === id);
      if (!font) fail(404, 'Esa tipografía ya no existe.');
      if (fontInUse(content, id)) fail(409, 'Esa tipografía se está usando en la web. Cámbiala antes de borrarla.');
      // Los archivos se quedan: una versión anterior de la web puede necesitarlos.
      const { [id]: _, ...rest } = fonts;
      store({ fonts: rest });
      return {};
    });
  }
  if (kind === 'projects' || kind === 'posts') {
    const noun = kind === 'projects' ? 'proyecto' : 'publicación';
    return locked(() => {
      const state = withPending(load());
      if (method === 'POST' && !id) {
        const r = (kind === 'projects' ? createProject : createPost)(state.content, state.media, input);
        save(state, { content: r.next }, user.name, `Crear ${noun}`);
        return { item: r.item, path: kind === 'projects' ? projectPath(r.item) : postPath(r.item) };
      }
      if (method === 'POST' && kind === 'projects' && action === 'move') {
        const r = moveProject(state.content, id, Number(input.dir));
        if (r.next !== state.content) save(state, { content: r.next }, user.name, 'Ordenar proyectos');
        return {};
      }
      if (method === 'DELETE' && id && !action) {
        save(state, { content: removeItem(state.content, kind, id).next }, user.name, `Borrar ${noun}`);
        return {};
      }
      return fail(404, 'No encontrado.');
    });
  }

  // Solicitudes: administradores y quien tenga el permiso
  if (kind === 'requests') {
    if (!publicUser(user).seesRequests) fail(403, 'No tienes permiso para ver las solicitudes.');
    if (is('GET requests')) return { requests: listRequests().map(requestOut).reverse(), statuses: STATUSES };
    return locked(() => {
      const r = listRequests().find((x) => x.id === id);
      if (!r) fail(404, 'Esa solicitud ya no existe.');
      if (method === 'DELETE') {
        requestSheet().deleteRow(r.row);
        return {};
      }
      if (method !== 'PATCH') fail(404, 'No encontrado.');
      if (input.status !== undefined && !STATUSES.includes(input.status)) fail(400, 'Estado no válido.');
      if (input.followUp && !/^\d{4}-\d{2}-\d{2}$/.test(input.followUp)) fail(400, 'La fecha no es válida.');
      if (input.status !== undefined) r.status = input.status;
      if (input.notes !== undefined) r.notes = String(input.notes).slice(0, 5000);
      if (input.followUp !== undefined) r.followUp = input.followUp;
      requestSheet().getRange(r.row, 1, 1, REQUEST.length).setValues([requestCells(r)]);
      return { request: requestOut(r) };
    });
  }

  // Solo administradores
  if (user.role !== 'admin') fail(403, 'Solo un administrador puede hacer esto.');
  if (is('GET users')) return { users: users().map(publicUser) };
  if (is('POST users')) return locked(() => ({ user: publicUser(newUser(input, input.role === 'admin' ? 'admin' : 'editor')) }));
  if (kind === 'users') {
    return locked(() => {
      const all = users();
      const target = all.find((u) => u.id === id);
      if (!target) fail(404, 'Ese usuario ya no existe.');
      if (method === 'DELETE') {
        if (id === user.id) fail(400, 'No puedes borrar tu propio usuario.');
        writeProp('USUARIOS', all.filter((u) => u !== target));
        closeSessions((_, s) => s.id === id);
        return {};
      }
      if (method !== 'PATCH') fail(404, 'No encontrado.');
      if (input.role && input.role !== 'admin' && target.role === 'admin' && all.filter((u) => u.role === 'admin').length === 1) fail(400, 'Tiene que quedar al menos un administrador.');
      if (input.secret) target.lock = lock(input.secret);
      if (input.name) target.name = String(input.name).trim().slice(0, 80) || target.name;
      if (input.role) target.role = input.role === 'admin' ? 'admin' : 'editor';
      if (input.seesRequests !== undefined) target.seesRequests = Boolean(input.seesRequests);
      writeProp('USUARIOS', all);
      if (input.secret) closeSessions((key, s) => s.id === id && key !== sha(token));
      return { user: publicUser(target) };
    });
  }
  if (is('GET settings')) return { settings: load().settings };
  if (is('PATCH settings')) {
    return locked(() => {
      const state = load();
      const s = { ...state.settings };
      for (const k of ['showWhatsapp', 'showPosts']) if (input[k] !== undefined) s[k] = Boolean(input[k]);
      if (input.whatsapp !== undefined) {
        s.whatsapp = String(input.whatsapp).replace(/\D/g, '');
        if (s.whatsapp.length < 8 || s.whatsapp.length > 15) fail(400, 'Escribe el teléfono con prefijo, por ejemplo 34 633 311 337.');
      }
      if (input.notifyEmail !== undefined) {
        s.notifyEmail = String(input.notifyEmail).trim();
        if (s.notifyEmail && !EMAIL.test(s.notifyEmail)) fail(400, 'Revisa el email.');
      }
      if (input.siteUrl !== undefined) s.siteUrl = checkSite(input.siteUrl);
      save(state, { settings: s }, user.name, 'ajustes');
      return { settings: s };
    });
  }
  if (is('GET versions')) {
    const versions = rowsOf(versionSheet()).slice(1).map((r) => r.slice(0, 4).map((c) => String(c).slice(1))).map(([vid, date, who, summary]) => ({ id: vid, date, who, summary })).reverse();
    return { versions, zip: `https://github.com/${repo()}/archive/refs/heads/${branch()}.zip` };
  }
  if (kind === 'versions' && method === 'POST' && action === 'restore') {
    return locked(() => {
      const found = rowsOf(versionSheet()).slice(1).find((r) => r[0] === `|${id}`);
      if (!found) fail(404, 'Esa versión ya no está disponible.');
      save(load(), { content: unpack(found.slice(4)) }, user.name, 'Recuperar una versión anterior');
      return {};
    });
  }
  if (is('GET backup')) {
    const { pending, ...state } = load();
    return { copia: { ...state, solicitudes: listRequests().map(requestOut) } };
  }
  return fail(404, 'No encontrado.');
}

function checkSite(value) {
  const s = String(value).trim().replace(/\/+$/, '');
  if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[\w.-]+)*$/i.test(s)) fail(400, 'Escribe la dirección completa, por ejemplo https://www.armstudi0.com');
  return s;
}

function doPost(e) {
  let out;
  try {
    out = { ...route(JSON.parse(e.postData.contents)), status: 200 };
  } catch (err) {
    if (!(err instanceof ContentError)) console.error(err.stack || err);
    out = err instanceof ContentError ? { status: err.status, error: err.message } : { status: 500, error: 'Algo ha fallado. Inténtalo de nuevo.' };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
function doGet() {
  return ContentService.createTextOutput('La parte privada de la web de ARM Studio funciona.');
}

// Menú de la hoja ----------------------------------------------------------------------
function onOpen() {
  SpreadsheetApp.getUi().createMenu('ARM Studio')
    .addItem('Instalar', 'instalar')
    .addItem('Cambiar la clave de GitHub', 'cambiarClave')
    .addItem('Código para un nuevo administrador', 'nuevoCodigo')
    .addItem('Volver a publicar toda la web', 'publicarTodo')
    .addToUi();
}
function askFor(title, text) {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt(title, text, ui.ButtonSet.OK_CANCEL);
  return r.getSelectedButton() === ui.Button.OK ? r.getResponseText().trim() : '';
}
/** Muestra los errores con palabras en lugar del aviso técnico de Google. */
function guarded(fn) {
  try {
    fn();
  } catch (err) {
    console.error(err.stack || err);
    SpreadsheetApp.getUi().alert(err instanceof ContentError ? err.message : `No se ha podido terminar: ${err.message}`);
  }
}
function saveKey() {
  const key = askFor('Clave de GitHub', 'Pega la clave que has creado en GitHub. Empieza por github_pat_');
  if (!key) return false;
  if (!/^(github_pat_|ghp_)\w+$/.test(key)) fail(400, 'Eso no parece una clave de GitHub. Debe empezar por github_pat_');
  const old = PROPS.getProperty('GITHUB');
  PROPS.setProperty('GITHUB', key);
  try {
    // Crear un archivo suelto comprueba el permiso de escritura sin cambiar nada en la web.
    makeBlobs([Utilities.base64Encode('prueba')]);
  } catch (err) {
    if (old) PROPS.setProperty('GITHUB', old); else PROPS.deleteProperty('GITHUB');
    throw err;
  }
  return true;
}
function publishAll() {
  const state = load();
  commit('Web: publicar todo', { ...pagesOf(state), 'config.js': configFile(state) }, {});
}
function makeCode() {
  const code = randomId().slice(0, 10);
  PROPS.setProperty('CODIGO', code);
  return code;
}

function instalar() {
  guarded(() => {
    PROPS.setProperty('REPO', REPO);
    PROPS.setProperty('RAMA', RAMA);
    if (!PROPS.getProperty('GITHUB') && !saveKey()) return;
    const api = askFor('Dirección de la aplicación web', 'Pega la dirección que te ha dado Google al implementar. Acaba en /exec');
    if (!api) return;
    if (!/^https:\/\/script\.google\.com\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec$/.test(api)) fail(400, 'Esa dirección no es la de la aplicación web. Debe empezar por https://script.google.com y acabar en /exec');
    PROPS.setProperty('API', api);
    locked(() => {
      if (!rowsOf(dataSheet()).length) {
        const start = JSON.parse(Utilities.newBlob(Utilities.base64Decode(github('get', `contents/inicio.json?ref=${RAMA}`).content.replace(/\s/g, ''))).getDataAsString('UTF-8'));
        store({ ...start, pending: {} });
      }
      versionSheet();
      requestSheet();
      publishAll();
    });
    const done = `La web ya está conectada. En un par de minutos abre ${load().settings.siteUrl}/panel/`;
    SpreadsheetApp.getUi().alert(users().length ? done : `${done}\n\nCrea tu usuario con este código de instalación: ${PROPS.getProperty('CODIGO') || makeCode()}`);
  });
}
function cambiarClave() {
  guarded(() => { if (saveKey()) SpreadsheetApp.getUi().alert('Clave cambiada. Ya puedes guardar desde el panel.'); });
}
function nuevoCodigo() {
  guarded(() => {
    SpreadsheetApp.getUi().alert(`Código: ${makeCode()}\n\nEn el panel, pulsa «Tengo un código de instalación» y crea un usuario administrador nuevo. Sirve una sola vez.`);
  });
}
function publicarTodo() {
  guarded(() => { locked(publishAll); SpreadsheetApp.getUi().alert('Publicada. En un par de minutos verás la web al día.'); });
}
