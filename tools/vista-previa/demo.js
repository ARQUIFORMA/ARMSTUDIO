// Vista previa sin servidor: ejecuta las mismas plantillas y el mismo editor en el navegador.
// Los cambios viven en la memoria de esta pestaña.
import { createRenderer, projectPath, postPath } from './lib/render.js';
import { applyChanges, createPost, createProject, fontInUse, moveProject, removeItem } from './lib/content.js';

const load = async (f) => (await fetch(f)).json();
const [seed, media, fonts] = await Promise.all(['content', 'media', 'fonts'].map((f) => load(`data/${f}.json`)));
let content = seed;
let settings = { showWhatsapp: false, whatsapp: '34633311337', showPosts: false, notifyEmail: '', sheetsUrl: '' };
const user = { id: 'demo', name: 'Vista previa', username: 'vista-previa', role: 'admin', seesRequests: true };
const users = [user];
let versions = [];
let requests = [];
const files = {};
const frame = document.querySelector('iframe');
let path = '/';

const keep = (next, summary) => {
  versions.unshift({ id: crypto.randomUUID(), date: new Date().toISOString(), who: user.name, summary, content });
  content = next;
};
async function api(method, url, body) {
  const [, name, id, action] = url.pathname.match(/\/api\/([\w]+)(?:\/([\w-]+))?(?:\/([\w]+))?/);
  const json = typeof body === 'string' ? JSON.parse(body) : {};
  switch (`${method} ${name}${action ? `/${action}` : ''}`) {
    case 'GET me': return { user };
    case 'GET content': return { content, media, showPosts: settings.showPosts };
    case 'POST changes': keep(applyChanges(content, media, json.changes, fonts), `${json.changes.length} cambios en la web`); return { content };
    case 'POST media': {
      const list = (k) => url.searchParams.get(k).split(',').map(Number);
      const sizes = list('sizes');
      const mid = `u${crypto.randomUUID().slice(0, 12)}`;
      const type = new Uint8Array(await body.slice(0, 1).arrayBuffer())[0];
      const [ext, mime] = { 82: ['webp', 'image/webp'], 255: ['jpg', 'image/jpeg'] }[type] ?? ['png', 'image/png'];
      let at = 0;
      list('lengths').forEach((n, i) => { files[`${mid}-${sizes[i]}.${ext}`] = URL.createObjectURL(body.slice(at, at += n, mime)); });
      media[mid] = { w: list('w')[0], h: list('h')[0], sizes, ext, date: new Date().toISOString() };
      return { id: mid, media: media[mid] };
    }
    case 'POST fonts': {
      if (id) throw new Error('Traer tipografías de Google Fonts necesita el servidor. Aquí puedes probar a subir un archivo.');
      const tag = new TextDecoder('latin1').decode(await body.slice(0, 4).arrayBuffer());
      const ext = { wOF2: 'woff2', wOFF: 'woff', OTTO: 'otf', true: 'ttf', '\0\x01\0\0': 'ttf' }[tag];
      if (!ext) throw new Error('Ese archivo no es una tipografía WOFF2, WOFF, TTF u OTF.');
      const q = url.searchParams;
      const old = Object.values(fonts).find((f) => f.name === q.get('name'));
      if (old && !old.custom) throw new Error(`«${old.name}» ya está en la lista.`);
      const font = old ?? { id: `fuente-${crypto.randomUUID().slice(0, 6)}`, name: q.get('name'), custom: true, faces: [] };
      const file = `${crypto.randomUUID()}.${ext}`;
      files[file] = await new Promise((done) => {
        const reader = new FileReader();
        reader.onload = () => done(reader.result);
        reader.readAsDataURL(body);
      });
      font.faces.push({ file, weight: q.get('weight'), style: q.get('style') });
      fonts[font.id] = font;
      return { font };
    }
    case 'DELETE fonts':
      if (fontInUse(content, id)) throw new Error('Esa tipografía se está usando en la web. Cámbiala antes de borrarla.');
      delete fonts[id];
      return {};
    case 'POST projects': case 'POST posts': {
      const project = name === 'projects';
      const r = (project ? createProject : createPost)(content, media, json);
      keep(r.next, `Crear: ${r.item.title}`);
      return { item: r.item, path: project ? projectPath(r.item) : postPath(r.item) };
    }
    case 'POST projects/move': keep(moveProject(content, id, json.dir).next, 'Ordenar proyecto'); return {};
    case 'DELETE projects': case 'DELETE posts': { const r = removeItem(content, name, id); keep(r.next, `Borrar: ${r.item.title}`); return {}; }
    case 'POST contacto': requests.unshift({ id: crypto.randomUUID(), date: new Date().toISOString(), name: json.nombre, email: json.email, message: json.mensaje, status: 'nueva', notes: '', followUp: '' }); return {};
    case 'GET requests': return { requests: structuredClone(requests), statuses: ['nueva', 'contactada', 'en curso', 'cerrada'] };
    case 'PATCH requests': { const r = requests.find((x) => x.id === id); Object.assign(r, json); return { request: r }; }
    case 'DELETE requests': requests = requests.filter((x) => x.id !== id); return {};
    case 'GET users': return { users };
    case 'GET settings': return { settings, mailReady: true };
    case 'PATCH settings': settings = { ...settings, ...json, whatsapp: json.whatsapp.replace(/\D/g, '') }; return { settings };
    case 'GET versions': return { versions };
    case 'POST versions/restore': keep(versions.find((v) => v.id === id).content, 'Recuperar una versión anterior'); return {};
    default: throw new Error('Esto necesita el servidor. En la vista previa no está disponible.');
  }
}

window.demo = {
  get path() { return path; },
  file: (id, size, ext) => files[`${id}-${size}.${ext}`] ?? `m/${media[id].f}`,
  font: (file) => files[file] ?? `f/${file}`,
  go,
  fetch: async (url, { method = 'GET', body } = {}) => {
    try {
      return Response.json(await api(method, new URL(url, 'https://demo.invalid/'), body));
    } catch (err) {
      return Response.json({ error: err.message }, { status: err.status ?? 400 });
    }
  },
};

const PANEL = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Panel</title>
<link rel="stylesheet" href="css/site-fonts.css"><link rel="stylesheet" href="css/ui.css"><link rel="stylesheet" href="css/panel.css"></head><body class="ui"><div id="app"></div><script type="module" src="js/panel.js"></script></body></html>`;

function go(to) {
  const url = new URL(to, 'https://demo.invalid/');
  path = decodeURIComponent(url.pathname).normalize('NFC');
  const edit = url.searchParams.has('editar');
  let html = PANEL;
  if (path !== '/panel') {
    const r = createRenderer({ content, media, fonts, settings, edit, user: edit ? user : null, origin: '', version: 'demo' });
    const project = content.projects.find((p) => projectPath(p) === path && r.visible(p));
    const post = content.posts.find((p) => postPath(p) === path && r.visible(p));
    html = path === '/' ? r.homePage() : path === '/proyectos' ? r.listing() : path === '/publicaciones' ? r.postsPage() : project ? r.projectPage(project) : post ? r.postPage(post) : r.notFound();
    html = html.replace(/<link rel="(?:canonical|preload|icon)"[^>]*>/g, '').replace(/(href|src)="\/(?:panel\/)?([\w-]+)\.(css|js)\?v=demo"/g, '$1="$3/$2.$3"');
  }
  frame.srcdoc = html.replace('<head>', '<head><script>window.demo=parent.demo;window.fetch=demo.fetch</script>');
  frame.onload = () => ready(url.hash);
  for (const [id, on] of [['ver', path !== '/panel' && !edit], ['editar', edit], ['panel', path === '/panel']]) document.getElementById(id).setAttribute('aria-pressed', on);
}
const jump = (doc, hash) => doc.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
function ready(hash) {
  const doc = frame.contentDocument;
  if (path === '/panel') frame.contentWindow.location.hash = hash;
  else if (hash) jump(doc, hash);
  doc.addEventListener('click', (ev) => {
    const a = ev.target.closest('a[href]');
    if (!a || ev.defaultPrevented) return;
    const href = a.getAttribute('href');
    if (/^(https?|mailto|tel|blob):/.test(href)) return;
    ev.preventDefault();
    if (!href.startsWith('#')) {
      const [p, h] = href.split('#');
      if (h && p === path) jump(doc, `#${h}`);
      else go(href);
    } else if (path === '/panel') frame.contentWindow.location.hash = href;
    else jump(doc, href);
  });
}
document.getElementById('ver').onclick = () => go(path === '/panel' ? '/' : encodeURI(path));
document.getElementById('editar').onclick = () => go(`${path === '/panel' ? '/' : encodeURI(path)}?editar`);
document.getElementById('panel').onclick = () => go('/panel');
go('/');
