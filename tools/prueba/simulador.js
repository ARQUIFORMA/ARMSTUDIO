// Google y GitHub de mentira, en memoria: permiten probar la web completa sin cuentas ni internet.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';
import { SITE, createSite, googleCode } from '../crear.js';

const API = 'https://script.google.com/macros/s/PRUEBA/exec';
const KEY = 'github_pat_prueba';
const sha1 = (v) => crypto.createHash('sha1').update(v).digest('hex');
const signed = (buffer) => Array.from(buffer, (b) => (b > 127 ? b - 256 : b));

/** Repositorio con la misma API que usa el código: blobs, trees, commits y refs. */
export function fakeGitHub(files) {
  const blobs = new Map();
  const trees = new Map();
  const commits = new Map();
  const blob = (data) => { const id = sha1(data); blobs.set(id, data); return id; };
  const tree = (map) => { const id = sha1(JSON.stringify([...map].sort())); trees.set(id, map); return id; };
  const commit = (c) => { const id = sha1(JSON.stringify(c) + commits.size); commits.set(id, c); return id; };
  let head = commit({ tree: tree(new Map(Object.entries(files).map(([p, d]) => [p, blob(d)]))), parents: [], message: 'Inicio' });
  const self = {
    down: 0, beforeRef: null, log: () => { const out = []; for (let c = commits.get(head); c; c = commits.get(c.parents[0])) out.push(c.message); return out; },
    file: (p) => blobs.get(trees.get(commits.get(head).tree).get(p)),
    push: (p, data) => { const map = new Map(trees.get(commits.get(head).tree)); map.set(p, blob(Buffer.from(data))); head = commit({ tree: tree(map), parents: [head], message: 'Otra persona' }); },
    handle(url, { method, headers, payload }) {
      const at = url.replace('https://api.github.com/repos/ARQUIFORMA/ARMSTUDIO/', '');
      const body = payload ? JSON.parse(payload) : null;
      if (self.down) return [self.down, {}];
      if (headers.Authorization !== `Bearer ${KEY}`) return [401, {}];
      const is = (m, p) => method === m && at === p;
      if (is('get', 'git/ref/heads/main')) return [200, { object: { sha: head } }];
      if (method === 'get' && at.startsWith('git/commits/')) return [200, { tree: { sha: commits.get(at.slice(12)).tree } }];
      if (method === 'get' && at.startsWith('contents/')) return [200, { content: self.file(at.slice(9).split('?')[0]).toString('base64').replace(/.{60}/g, '$&\n') }];
      if (is('post', 'git/blobs')) return [201, { sha: blob(Buffer.from(body.content, body.encoding)) }];
      if (is('post', 'git/trees')) {
        const map = new Map(trees.get(body.base_tree));
        for (const f of body.tree) {
          if (f.sha === null) { if (!map.delete(f.path)) return [422, { message: `No existe ${f.path}` }]; } else {
            const id = f.sha ?? blob(Buffer.from(f.content));
            if (!blobs.has(id)) return [422, {}];
            map.set(f.path, id);
          }
        }
        return [201, { sha: tree(map) }];
      }
      if (is('post', 'git/commits')) return [201, { sha: commit(body) }];
      if (is('patch', 'git/refs/heads/main')) {
        const run = self.beforeRef;
        self.beforeRef = null;
        run?.();
        if (commits.get(body.sha).parents[0] !== head) return [422, {}];
        head = body.sha;
        return [200, {}];
      }
      return [404, {}];
    },
  };
  return self;
}

function fakeSheet(name) {
  const rows = [];
  let columns = 26;
  const width = () => Math.max(0, ...rows.map((r) => r.findLastIndex((c) => c !== '') + 1));
  const clean = (v) => {
    if (typeof v === 'string' && v.length > 50000) throw new Error('Celda demasiado larga');
    if (typeof v === 'string' && v.startsWith("'")) return v.slice(1);
    if (typeof v === 'string' && /^[=+]/.test(v)) return '#FÓRMULA';
    return typeof v === 'string' && v.trim() && !Number.isNaN(Number(v)) ? Number(v) : v;
  };
  const range = (r, c, h, w) => ({
    getValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_x, j) => rows[r - 1 + i]?.[c - 1 + j] ?? '')),
    getDisplayValues() { return this.getValues().map((x) => x.map(String)); },
    setValues(values) {
      if (values.length !== h || values.some((v) => v.length !== w)) throw new Error('Tamaño incorrecto');
      if (c - 1 + w > columns) throw new Error('Faltan columnas');
      values.forEach((v, i) => { const row = (rows[r - 1 + i] ??= []); v.forEach((x, j) => { row[c - 1 + j] = clean(x); }); });
      for (let i = 0; i < rows.length; i += 1) rows[i] ??= [];
    },
  });
  return {
    rows, getName: () => name, hideSheet() {}, getLastRow: () => rows.length, getLastColumn: width, getMaxColumns: () => columns,
    insertColumnsAfter: (_, n) => { columns += n; }, getRange: range, getDataRange: () => range(1, 1, Math.max(1, rows.length), Math.max(1, width())),
    appendRow(row) { range(rows.length + 1, 1, 1, row.length).setValues([row]); }, deleteRow: (r) => rows.splice(r - 1, 1), deleteRows: (r, n) => rows.splice(r - 1, n),
  };
}

/** Ejecuta google/Codigo.gs con los servicios de Google que necesita. */
export function fakeGoogle(github, answers = [KEY, API]) {
  const props = new Map();
  const cache = new Map();
  const sheets = new Map();
  const self = { props, cache, sheets, mails: [], alerts: [], answers, mailFails: false };
  const response = ([code, data]) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(data) });
  const ui = {
    ButtonSet: { OK_CANCEL: 1 }, Button: { OK: 'ok', CANCEL: 'no' }, alert: (t) => self.alerts.push(t),
    prompt: () => { const a = self.answers.shift(); return { getSelectedButton: () => (a === undefined ? 'no' : 'ok'), getResponseText: () => a }; },
  };
  const globals = {
    console: { error() {} },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k) => props.get(k) ?? null, deleteProperty: (k) => props.delete(k),
      setProperty: (k, v) => { if (Buffer.byteLength(v) > 9216) throw new Error('Propiedad demasiado larga'); props.set(k, v); },
    }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    SpreadsheetApp: {
      flush() {}, getUi: () => ui,
      getActiveSpreadsheet: () => ({ getSheetByName: (n) => sheets.get(n) ?? null, insertSheet: (n) => { sheets.set(n, fakeSheet(n)); return sheets.get(n); } }),
    },
    UrlFetchApp: { fetch: (url, o) => response(github.handle(url, o)), fetchAll: (list) => list.map((o) => response(github.handle(o.url, o))) },
    MailApp: { sendEmail: (m) => { if (self.mailFails) throw new Error('Sin cuota'); self.mails.push(m); } },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text) => ({ text, setMimeType() { return this; } }) },
    Utilities: {
      Charset: { UTF_8: 'utf8' }, DigestAlgorithm: { SHA_256: 'sha256' }, getUuid: () => crypto.randomUUID(),
      computeDigest: (a, s) => signed(crypto.createHash(a).update(s, 'utf8').digest()),
      base64Decode: (s) => { if (typeof s !== 'string') throw new Error('Datos no válidos'); return signed(Buffer.from(s, 'base64')); },
      base64Encode: (v) => Buffer.from(v).toString('base64'),
      newBlob: (bytes) => ({ getDataAsString: () => Buffer.from(bytes).toString('utf8') }),
    },
  };
  const context = vm.createContext(globals);
  // Google puede no tener estas funciones: se quitan para probar los sustitutos.
  vm.runInContext('delete Object.hasOwn; delete Array.prototype.at;', context);
  vm.runInContext(googleCode(), context, { filename: 'Codigo.gs' });
  self.menu = (name) => context[name]();
  self.post = (text) => context.doPost({ postData: { contents: text } }).text;
  return self;
}

const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', json: 'application/json', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', woff2: 'font/woff2', xml: 'application/xml', txt: 'text/plain' };

/** Prepara la web, el repositorio y Google ya instalados. */
export function world(dir) {
  createSite(dir);
  const files = Object.fromEntries(fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(path.join(dir, f)).isFile())
    .map((f) => [f.split(path.sep).join('/').normalize('NFC'), fs.readFileSync(path.join(dir, f))]));
  const github = fakeGitHub(files);
  const google = fakeGoogle(github);
  google.menu('instalar');
  return { github, google, code: google.props.get('CODIGO') };
}

/** Sirve el repositorio como GitHub Pages: /x sale de x.html, y lo que no existe de 404.html. */
export function serve({ github, google }) {
  const base = new URL(SITE).pathname;
  return http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname === '/google') {
      let text = '';
      for await (const c of req) text += c;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(google.post(text));
    }
    if (!pathname.startsWith(`${base}/`)) { res.writeHead(302, { Location: `${base}/` }); return res.end(); }
    const want = decodeURIComponent(pathname.slice(base.length + 1)).normalize('NFC');
    const options = want === '' || want.endsWith('/') ? [`${want}index.html`] : [want, `${want}.html`];
    const found = options.find((f) => github.file(f));
    if (!found && github.file(`${want}/index.html`)) { res.writeHead(301, { Location: `${pathname}/` }); return res.end(); }
    let data = github.file(found ?? '404.html');
    const ext = (found ?? '404.html').split('.').pop();
    // El navegador de pruebas habla con el Google de mentira.
    if (ext === 'html' || found === 'config.js') data = data.toString().replaceAll(API, `http://${req.headers.host}/google`);
    res.writeHead(found ? 200 : 404, { 'Content-Type': TYPES[ext] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    return res.end(data);
  });
}
