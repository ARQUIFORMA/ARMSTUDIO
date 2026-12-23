// Código de la web de ARM Studio para Google. Generado con: node tools/crear.js

/** @OnlyCurrentDoc */
// La línea anterior limita el permiso a esta hoja: el código no puede ver ninguna otra.

// Repositorio y rama donde está la web en GitHub.
const REPO = 'ARQUIFORMA/ARMSTUDIO';
const RAMA = 'main';

// Funciones de JavaScript que Google todavía no incluye.
if (!globalThis.structuredClone) globalThis.structuredClone = (v) => JSON.parse(JSON.stringify(v));
if (!globalThis.crypto) globalThis.crypto = { randomUUID: () => Utilities.getUuid() };
if (!Object.hasOwn) Object.hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
if (!Array.prototype.at) Object.defineProperty(Array.prototype, 'at', { value(i) { return this[i < 0 ? this.length + i : i]; } });

const VERSION = '08a1786a';

// ---- public/look.js
const { ROLES, family, faceCss, rolesCss, itemStyle } = (() => {
// Aspecto que se puede cambiar desde el editor. Lo usan Google y el navegador.

/** Grupos de textos que comparten tipografía en el diseño original. */
const ROLES = {
  jost: ['Menú, botones, pie y textos de portada', ['--jost']],
  dmserif: ['Títulos de la portada y del pie', ['--dmserif']],
  raleway: ['Títulos de servicios, frase y contacto', ['--raleway']],
  inter: ['Textos de servicios y formulario', ['--inter', '--inter-var']],
  cormorant: ['Títulos de los proyectos', ['--cormorant']],
  mulish: ['Textos de los proyectos', ['--mulish', '--switzer']],
};

const FORMATS = { woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' };

/** Las originales conservan su nombre; el resto usa uno propio para no chocar con las del ordenador. */
const family = (font) => (font.original ? font.name : `arm-${font.id}`);
const faceCss = (font, base = '') => (font.original ? '' : font.faces.map((f) =>
  `@font-face{font-family:"${family(font)}";src:url(${f.src ?? `${base}/fonts/${f.file}`}) format("${FORMATS[f.file.split('.').pop()]}");font-weight:${f.weight};font-style:${f.style};font-display:swap}`).join(''));

function rolesCss(roles, fonts) {
  const vars = Object.entries(roles).filter(([role, id]) => ROLES[role] && fonts[id])
    .flatMap(([role, id]) => ROLES[role][1].map((v) => `${v}:"${family(fonts[id])}"`));
  return vars.length ? `:root{${vars.join(';')}}` : '';
}

/** Estilo en línea de un elemento: tipografía, alineación y desplazamiento. */
function itemStyle(item, fonts) {
  if (!item) return '';
  return [
    item.font && fonts[item.font] && `font-family:'${family(fonts[item.font])}',sans-serif`,
    item.align && `text-align:${item.align}`,
    (item.x || item.y) && `--x:${item.x || 0}px;--y:${item.y || 0}px`,
  ].filter(Boolean).join(';');
}
return { ROLES, family, faceCss, rolesCss, itemStyle };
})();

// ---- lib/content.js
const { ContentError, applyChanges, fontInUse, slugify, createProject, createPost, removeItem, moveProject } = (() => {
// Operaciones sobre el contenido y validación de cada campo editable.

class ContentError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const text = (max) => (v) => {
  if (typeof v !== 'string') throw new ContentError('El texto no es válido.');
  if (v.length > max) throw new ContentError(`El texto es demasiado largo (máximo ${max} caracteres).`);
  return v.replace(/\r\n?/g, '\n');
};
const bool = (v) => {
  if (typeof v !== 'boolean') throw new ContentError('Valor no válido.');
  return v;
};
const link = (v) => {
  const s = text(2000)(v).trim();
  if (s && !/^(https?:\/\/|mailto:|tel:)/i.test(s)) throw new ContentError('El enlace debe empezar por https://');
  return s;
};
// Desplazamiento a mano, con un límite para que nada se pierda fuera de la página.
const offset = (v) => {
  const out = {};
  for (const k of ['x', 'y']) {
    if (!v[k]) continue;
    if (!Number.isInteger(v[k]) || Math.abs(v[k]) > 600) throw new ContentError('No se puede mover tan lejos.');
    out[k] = v[k];
  }
  return out;
};
const font = (v, ctx) => {
  if (v && !Object.hasOwn(ctx.fonts, v)) throw new ContentError('No se encuentra la tipografía.');
  return v || null;
};
const look = (v, ctx) => {
  if (v === null) return null;
  if (typeof v !== 'object') throw new ContentError('El aspecto no es válido.');
  if (v.align && !['left', 'center', 'right'].includes(v.align)) throw new ContentError('Alineación no válida.');
  const out = { ...(font(v.font, ctx) ? { font: v.font } : {}), ...(v.align ? { align: v.align } : {}), ...offset(v) };
  return Object.keys(out).length ? out : null;
};
const image = (v, ctx) => {
  if (!v || typeof v.id !== 'string' || !Object.hasOwn(ctx.media, v.id)) throw new ContentError('No se encuentra la foto.');
  const out = { id: v.id };
  if (v.pos) {
    if (!/^\d{1,3}(\.\d+)?% \d{1,3}(\.\d+)?%$/.test(v.pos)) throw new ContentError('Encuadre no válido.');
    out.pos = v.pos;
  }
  if (v.alt) out.alt = text(300)(v.alt);
  return Object.assign(out, offset(v));
};
const list = (item, max) => (v, ctx) => {
  if (!Array.isArray(v) || v.length > max) throw new ContentError('La lista no es válida.');
  return v.map((x) => item(x, ctx));
};
const fact = (v) => ({ label: text(120)(v?.label ?? ''), value: text(600)(v?.value ?? ''), link: link(v?.link ?? '') });
const rows = list((n) => {
  if (![1, 2, 4].includes(n)) throw new ContentError('Fila no válida.');
  return n;
}, 200);
const category = (v, ctx) => {
  if (!ctx.content.categories.some((c) => c.id === v)) throw new ContentError('Elige una categoría.');
  return v;
};
const date = (v) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw new ContentError('La fecha no es válida.');
  return v;
};

const short = text(300);
const long = text(12000);
const project = {
  listTitle: short, place: short, title: short, text: long, sectionTitle: short, sectionText: short,
  cover: image, hero: image, photos: list(image, 200), gallery: list(image, 400), rows, facts: list(fact, 30),
  category, listed: bool, hidden: bool, flip: bool, next: (v, ctx) => {
    if (v && !ctx.content.projects.some((p) => p.id === v)) throw new ContentError('No existe ese proyecto.');
    return v;
  },
};
const post = { title: short, date, excerpt: text(600), text: long, cover: image, photos: list(image, 200), hidden: bool };
const cat = { title: short, listTitle: short, footerTitle: short, text: long, image };

// Los textos de estas secciones son cadenas; las imágenes, objetos {id}.
const section = (current) => (typeof current === 'string' ? long : image);
const collections = { projects: project, posts: post, categories: cat };

function locate(content, path) {
  const parts = String(path).split('.');
  if (parts[0] === 'style') {
    const group = Object.hasOwn(content.style, parts[1]) ? content.style[parts[1]] : null;
    const key = parts.slice(2).join('.');
    if (parts[1] === 'roles' && Object.hasOwn(ROLES, key)) return { target: group, key, check: font };
    if (parts[1] === 'flip' && ['about', 'services', 'contact'].includes(key)) return { target: group, key, check: bool };
    if (parts[1] === 'items' && parts[2] !== 'style') {
      // Solo se da aspecto a textos que existen.
      const of = locate(content, key);
      if (typeof of.target[of.key] === 'string') return { target: group, key, check: look };
    }
    throw new ContentError('Ese campo no se puede editar.');
  }
  if (['site', 'home', 'footer', 'blog'].includes(parts[0]) && parts.length === 2) {
    const target = content[parts[0]];
    if (Object.hasOwn(target, parts[1])) return { target, key: parts[1], check: section(target[parts[1]]) };
  }
  const schema = Object.hasOwn(collections, parts[0]) ? collections[parts[0]] : null;
  if (schema && parts.length === 3 && Object.hasOwn(schema, parts[2])) {
    const target = content[parts[0]].find((x) => x.id === parts[1]);
    if (!target) throw new ContentError('Ese elemento ya no existe. Recarga la página.', 409);
    return { target, key: parts[2], check: schema[parts[2]] };
  }
  throw new ContentError('Ese campo no se puede editar.');
}

// Compara sin depender del orden de las claves.
const canon = (v) =>
  JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));

/** Aplica cambios [{path, value, prev}] sobre una copia. Si otro usuario tocó el mismo campo, avisa. */
function applyChanges(content, media, changes, fonts = {}) {
  if (!Array.isArray(changes) || !changes.length || changes.length > 500) throw new ContentError('No hay cambios que guardar.');
  const next = structuredClone(content);
  for (const c of changes) {
    const { target, key, check } = locate(next, c.path);
    const value = check(c.value, { content: next, media, fonts });
    const now = target[key] ?? null;
    if (c.prev !== undefined && canon(c.prev) !== canon(now) && canon(value) !== canon(now)) {
      throw new ContentError('Otra persona ha cambiado lo mismo mientras editabas. Copia tu texto, recarga la página y vuelve a aplicarlo.', 409);
    }
    if (value === null) delete target[key];
    else target[key] = value;
  }
  return next;
}

/** Indica dónde se usa una tipografía, para no borrar una en uso. */
const fontInUse = (content, id) =>
  Object.values(content.style.roles).includes(id) || Object.values(content.style.items).some((x) => x.font === id);

const slugify = (s) =>
  String(s).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80);

function uniqueSlug(base, taken) {
  let slug = base || 'sin-titulo';
  for (let i = 2; taken.has(slug); i += 1) slug = `${base || 'sin-titulo'}-${i}`;
  return slug;
}

function createProject(content, media, input) {
  const ctx = { content, media };
  const title = short(input.title ?? '').trim();
  if (!title) throw new ContentError('Escribe el nombre del proyecto.');
  const images = list(image, 400)(input.images ?? [], ctx);
  if (!images.length) throw new ContentError('Añade al menos una foto.');
  const cid = category(input.category, ctx);
  const [hero, ...rest] = images;
  const gallery = rest.slice(5);
  const p = {
    id: crypto.randomUUID().slice(0, 8),
    slug: uniqueSlug(slugify(title), new Set(content.projects.filter((x) => x.category === cid).map((x) => x.slug))),
    category: cid,
    listTitle: title.toUpperCase(),
    place: short(input.place ?? '').trim().toUpperCase(),
    title,
    text: long(input.text ?? '').trim(),
    facts: list(fact, 30)(input.facts ?? []).filter((f) => f.value.trim()),
    sectionTitle: 'RESIDENTIAL ARCHITECTURE',
    sectionText: 'RESIDENTIAL ARCHITECTURE',
    cover: hero, hero,
    photos: rest.slice(0, 5),
    gallery,
    rows: [],
    tabletCols: 1,
    listed: true,
    flip: false,
    hidden: Boolean(input.hidden),
    next: '',
  };
  // La carpeta de la dirección se fija al crear: cambiar de categoría no rompe enlaces compartidos.
  p.path = `/${content.categories.find((c) => c.id === cid).folder}/${p.slug}`;
  const next = structuredClone(content);
  next.projects.push(p);
  return { next, item: p };
}

function createPost(content, media, input) {
  const title = short(input.title ?? '').trim();
  if (!title) throw new ContentError('Escribe el título de la publicación.');
  const images = list(image, 200)(input.images ?? [], { content, media });
  if (!images.length) throw new ContentError('Añade al menos una foto.');
  const body = long(input.text ?? '').trim();
  const p = {
    id: crypto.randomUUID().slice(0, 8),
    slug: uniqueSlug(slugify(title), new Set(content.posts.map((x) => x.slug))),
    title,
    date: new Date().toISOString().slice(0, 10),
    excerpt: body.split('\n')[0].slice(0, 200),
    text: body,
    cover: images[0],
    photos: images.slice(1),
    hidden: Boolean(input.hidden),
  };
  const next = structuredClone(content);
  next.posts.unshift(p);
  return { next, item: p };
}

function removeItem(content, collection, id) {
  const next = structuredClone(content);
  const i = next[collection].findIndex((x) => x.id === id);
  if (i < 0) throw new ContentError('Ese elemento ya no existe.', 404);
  const [item] = next[collection].splice(i, 1);
  if (collection === 'projects') next.projects.forEach((p) => { if (p.next === id) p.next = ''; });
  for (const key of Object.keys(next.style.items)) if (key.startsWith(`${collection}.${id}.`)) delete next.style.items[key];
  return { next, item };
}

/** Mueve un proyecto una posición dentro de su categoría (dir = -1 | 1). */
function moveProject(content, id, dir) {
  const next = structuredClone(content);
  const item = next.projects.find((p) => p.id === id);
  if (!item) throw new ContentError('Ese proyecto ya no existe.', 404);
  const peers = next.projects.filter((p) => p.category === item.category);
  const other = peers[peers.indexOf(item) + (dir < 0 ? -1 : 1)];
  if (!other) return { next: content, item };
  const a = next.projects.indexOf(item);
  const b = next.projects.indexOf(other);
  [next.projects[a], next.projects[b]] = [other, item];
  return { next, item };
}
return { ContentError, applyChanges, fontInUse, slugify, createProject, createPost, removeItem, moveProject };
})();

// ---- public/render.js
const { esc, fileUrl, projectPath, postPath, createRenderer } = (() => {
// Plantillas públicas. Con `edit` activo añaden los atributos que usa el editor visual.

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const ICONS = {
  arrow: 'M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z',
  instagram: 'M7.8 2h8.4C19.4 2 22 4.6 22 7.8v8.4a5.8 5.8 0 0 1-5.8 5.8H7.8C4.6 22 2 19.4 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2m-.2 2A3.6 3.6 0 0 0 4 7.6v8.8C4 18.39 5.61 20 7.6 20h8.8a3.6 3.6 0 0 0 3.6-3.6V7.6C20 5.61 18.39 4 16.4 4H7.6m9.65 1.5a1.25 1.25 0 0 1 1.25 1.25A1.25 1.25 0 0 1 17.25 8 1.25 1.25 0 0 1 16 6.75a1.25 1.25 0 0 1 1.25-1.25M12 7a5 5 0 0 1 5 5 5 5 0 0 1-5 5 5 5 0 0 1-5-5 5 5 0 0 1 5-5m0 2a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3z',
  mail: 'M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z',
  whatsapp: 'M16.75 13.96c.25.13.41.2.46.3.06.11.04.61-.21 1.18-.2.56-1.24 1.1-1.7 1.12-.46.02-.47.36-2.96-.73-2.49-1.09-3.99-3.75-4.11-3.92-.12-.17-.96-1.38-.92-2.61.05-1.22.69-1.8.95-2.04.24-.26.51-.29.68-.26h.47c.15 0 .36-.06.55.45l.69 1.87c.06.13.1.28.01.44l-.27.41-.39.42c-.12.12-.26.25-.12.5.12.26.62 1.09 1.32 1.78.91.88 1.71 1.17 1.95 1.3.24.14.39.12.54-.04l.81-.94c.19-.25.35-.19.58-.11l1.67.88M12 2a10 10 0 0 1 10 10 10 10 0 0 1-10 10c-1.97 0-3.8-.57-5.35-1.55L2 22l1.55-4.65A9.969 9.969 0 0 1 2 12 10 10 0 0 1 12 2m0 2a8 8 0 0 0-8 8c0 1.72.54 3.31 1.46 4.61L4.5 19.5l2.89-.96A7.95 7.95 0 0 0 12 20a8 8 0 0 0 8-8 8 8 0 0 0-8-8z',
};
const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${ICONS[name]}"/></svg>`;

const fileUrl = (id, size, ext) => `/media/${id}-${size}.${ext}`;
const projectPath = (p) => p.path;
const postPath = (p) => `/publicaciones/${p.slug}`;
const mediaUrl = (media, id, width) => {
  const m = media[id];
  if (!m) return '';
  const size = m.sizes.find((s) => s >= width) ?? m.sizes.at(-1);
  return fileUrl(id, size, m.ext);
};

function createRenderer({ content, media, fonts, settings, edit, user, origin = '', base = '', api = '', version }) {
  const { site, home, footer, categories, projects, posts, blog, style } = content;
  const visible = (x) => edit || !x.hidden;
  const e = (path) => (edit ? ` data-e="${esc(path)}"` : '');

  /** Texto editable. Los saltos de línea se conservan con white-space. */
  const T = (tag, path, value, cls = '') => `<${tag} class="t ${cls}${moved(style.items[path])}"${look(path)}${e(path)}>${esc(value)}</${tag}>`;
  const moved = (o) => (o?.x || o?.y ? ' mv' : '');
  const css = (s) => (s ? ` style="${esc(s)}"` : '');
  const look = (path) => css(itemStyle(style.items[path], fonts));
  const shift = (o) => css(itemStyle({ x: o?.x, y: o?.y }, fonts));
  const flip = (on) => (on ? ' flip' : '');

  // Solo se cargan las tipografías que usa la web; en el editor, todas (el navegador baja las que muestra).
  const fontsCss = () => {
    const used = new Set([...Object.values(style.roles), ...Object.values(style.items).map((x) => x.font)]);
    return (edit ? Object.values(fonts) : [...used].map((id) => fonts[id]).filter(Boolean)).map((f) => faceCss(f, base)).join('') + rolesCss(style.roles, fonts);
  };

  const img = (image, { sizes = '100vw', alt = '', eager = false, path = '' } = {}) => {
    const m = media[image?.id];
    if (!m) return `<img class="ph" alt="" width="4" height="3"${path ? e(path) : ''}>`;
    const url = (s) => base + fileUrl(image.id, s, m.ext);
    const last = m.sizes.at(-1);
    const pos = image.pos ? ` style="object-position:${esc(image.pos)}"` : '';
    return `<img src="${url(last)}" srcset="${m.sizes.map((s) => `${url(s)} ${s}w`).join(', ')}" sizes="${sizes}" width="${m.w}" height="${m.h}" alt="${esc(image.alt || alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async"${pos}${path ? `${e(path)}${edit ? ` data-img='${esc(JSON.stringify(image))}'` : ''}` : ''}>`;
  };

  const postsOn = settings.showPosts;
  const mailto = `mailto:${footer.email.trim()}`;
  const wa = `https://wa.me/${settings.whatsapp}`;

  const nav = () => `
<header id="inicio" class="nav" data-nav>
  <a class="nav-logo" href="/" aria-label="ARM Studio, inicio">${img(site.logo, { sizes: '104px', alt: 'ARM Interior Design', eager: true })}</a>
  <button class="burger" type="button" aria-label="Abrir el menú" aria-expanded="false" aria-controls="menu"><span><i></i><i></i><i></i></span></button>
  <div class="nav-links" id="menu">
    <nav aria-label="Principal">
      <a href="/#inicio">${T('span', 'site.navHome', site.navHome)}</a>
      <a href="/#nosotros">${T('span', 'site.navAbout', site.navAbout)}</a>
      <a href="/proyectos" data-phone-href="/#proyectos">${T('span', 'site.navProjects', site.navProjects)}</a>
      ${postsOn ? `<a href="/publicaciones/">${T('span', 'site.navPosts', site.navPosts)}</a>` : ''}
    </nav>
    <a class="cta" href="/#contacto">${T('span', 'site.navContact', site.navContact)}${icon('arrow')}</a>
  </div>
</header>`;

  const foot = () => {
    // El símbolo © es el acceso discreto al panel.
    const copy = footer.copyright;
    const c = !edit && copy.startsWith('©') ? `<a class="door" href="/panel/" rel="nofollow" aria-label="Acceso privado">©</a>${esc(copy.slice(1))}` : esc(copy);
    return `
<footer class="foot">
  <div class="foot-in">
    <div class="foot-brand">
      <a class="foot-logo" href="/" aria-label="ARM Studio, inicio">${img(site.logo, { sizes: '145px', alt: 'ARM Interior Design' })}</a>
      ${T('p', 'footer.text', footer.text)}
      <div class="social">
        <a href="https://www.instagram.com/_arm_studi0/" target="_blank" rel="noopener" aria-label="Instagram">${icon('instagram')}</a>
        <a href="${esc(mailto)}" aria-label="Email">${icon('mail')}</a>
        <a href="${esc(wa)}" target="_blank" rel="noopener" aria-label="WhatsApp">${icon('whatsapp')}</a>
      </div>
    </div>
    <div class="foot-cols">
      <div>${T('h2', 'footer.navTitle', footer.navTitle)}<ul>
        <li><a href="/#inicio">${T('span', 'footer.navHome', footer.navHome)}</a></li>
        <li><a href="/#nosotros">${T('span', 'footer.navAbout', footer.navAbout)}</a></li>
        <li><a href="/#proyectos">${T('span', 'footer.navProjects', footer.navProjects)}</a></li>
        <li><a href="/#contacto">${T('span', 'footer.navContact', footer.navContact)}</a></li></ul></div>
      <div>${T('h2', 'footer.projectsTitle', footer.projectsTitle)}<ul>
        ${categories.map((c) => `<li><a href="/proyectos#${esc(c.anchor)}">${T('span', `categories.${c.id}.footerTitle`, c.footerTitle)}</a></li>`).join('\n        ')}</ul></div>
      <div class="foot-contact">${T('h2', 'footer.contactTitle', footer.contactTitle)}<address>
        <a href="https://maps.app.goo.gl/jjBrpWwjiZQceLtK7" target="_blank" rel="noopener">${T('span', 'footer.address', footer.address)}</a><br>
        <a href="${esc(mailto)}">${T('span', 'footer.email', footer.email)}</a><br>
        <a href="tel:+${esc(settings.whatsapp)}">${T('span', 'footer.phonePrefix', footer.phonePrefix)}</a> <a href="${esc(wa)}" target="_blank" rel="noopener">${T('span', 'footer.phone', footer.phone)}</a></address></div>
    </div>
  </div>
  <p class="copy t${moved(style.items['footer.copyright'])}"${look('footer.copyright')}${e('footer.copyright')}>${c}</p>
</footer>
${settings.showWhatsapp ? `<a class="wa" href="${esc(wa)}" target="_blank" rel="noopener" aria-label="Escríbenos por WhatsApp">${icon('whatsapp')}</a>` : ''}`;
  };

  // La web puede vivir en una carpeta (usuario.github.io/web): los enlaces internos la llevan delante.
  const inFolder = (html) => (edit || !base ? html : html.replace(/<a\b[^>]*>/g, (a) => a.replace(/(\s(?:data-phone-)?href=")\/(?!\/)/g, `$1${base}/`)));
  // La dirección de pruebas de GitHub no debe competir en Google con el dominio de verdad.
  const indexable = !/\.github\.io(\/|$)/.test(origin);

  const page = ({ title, description = site.description, path, body, cls = '', image = site.share, status = '' }) => {
    const share = mediaUrl(media, image.id, 1200);
    return inFolder(`<!doctype html>
<html lang="es"${edit ? ' class="editing"' : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description.slice(0, 300))}">
${status || edit || !indexable ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${esc(origin + encodeURI(path))}">`}
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description.slice(0, 300))}">
<meta property="og:image" content="${esc(origin + share)}">
<link rel="icon" href="${base}${mediaUrl(media, site.logo.id, 512)}" media="(prefers-color-scheme: light)">
<link rel="icon" href="${base}${mediaUrl(media, site.share.id, 512)}" media="(prefers-color-scheme: dark)">
<link rel="preload" href="${base}/fonts/jost.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${base}/site.css?v=${version}">
<style id="look">${fontsCss()}</style>
${edit ? `<link rel="stylesheet" href="${base}/panel/ui.css?v=${version}"><link rel="stylesheet" href="${base}/editor.css?v=${version}">` : `<script src="${base}/start.js?v=${version}"></script>`}
</head>
<body class="${cls}">
<a class="skip" href="#contenido">Saltar al contenido</a>
${body}
${edit ? `<script type="application/json" id="editor-data">${JSON.stringify({ content, user, media, fonts }).replace(/</g, '\\u003c')}</script>` : `<script src="${base}/site.js?v=${version}" defer></script>`}
</body>
</html>`);
  };

  const quote = () => {
    if (edit) return T('p', 'home.quote', home.quote, 'quote');
    let i = 0;
    const words = home.quote.split(/\s+/).filter(Boolean).map((w) =>
      `<span class="w">${[...w].map((ch) => `<span style="--i:${i++}">${esc(ch)}</span>`).join('')}</span>`);
    return `<p class="t quote${moved(style.items['home.quote'])}"${look('home.quote')}><span class="sr">${esc(home.quote)}</span><span aria-hidden="true">${words.join(' ')}</span></p>`;
  };

  const homePage = () => page({
    title: site.title, path: '/', cls: 'home', body: `
${edit ? '' : `<div class="loader" aria-hidden="true"><div class="loader-bg"></div><div class="loader-sun">${img(site.sun, { sizes: '139px', eager: true })}</div></div>`}
${nav()}
<main id="contenido">
<h1 class="sr">${esc(site.title)}</h1>
<section class="hero">${img(home.hero, { eager: true, path: 'home.hero' })}<div class="hero-content"></div></section>
<section id="nosotros" class="about${flip(style.flip.about)}"><div class="about-in">
  <div class="about-text">
    <div class="about-a">${T('h2', 'home.aboutTitle', home.aboutTitle)}${T('p', 'home.aboutText', home.aboutText)}</div>
    <div class="about-b">${T('h2', 'home.storyTitle', home.storyTitle)}${T('p', 'home.storyText', home.storyText)}</div>
  </div>
  <div class="about-img${moved(home.aboutImage)}"${shift(home.aboutImage)}>${img(home.aboutImage, { sizes: '(max-width: 809.98px) 100vw, 570px', alt: 'Alicia Resina, interiorista de ARM Studio', path: 'home.aboutImage' })}</div>
</div></section>
<section id="proyectos" class="services"><div class="cols${flip(style.flip.services)}">
  <div class="side">
    ${T('h2', 'home.projectsTitle', home.projectsTitle, 'side-title')}
    <ul>${categories.map((c) => `<li><a href="#${esc(c.homeAnchor)}" data-spy="${esc(c.homeAnchor)}">${T('span', `categories.${c.id}.title`, c.title)}</a></li>`).join('')}</ul>
  </div>
  <div class="right"><div class="right-in">
    ${categories.map((c) => `<article id="${esc(c.homeAnchor)}" class="service">
      <div class="service-text">${T('h3', `categories.${c.id}.title`, c.title)}${T('p', `categories.${c.id}.text`, c.text)}</div>
      <a class="shot" href="/proyectos#${esc(c.anchor)}" aria-label="Ver proyectos: ${esc(c.title)}">${img(c.image, { sizes: '(max-width: 809.98px) 100vw, 710px', alt: c.title, path: `categories.${c.id}.image` })}</a>
    </article>`).join('\n    ')}
  </div></div>
</div></section>
<section id="subheadline" class="statement"><div>${quote()}</div></section>
<section id="contacto" class="contact${flip(style.flip.contact)}">
  <div class="contact-form">
    <div class="contact-text">${T('h2', 'home.contactTitle', home.contactTitle, 'rise')}${T('p', 'home.contactText', home.contactText, 'rise late')}</div>
    <form data-api="${esc(api)}" novalidate>
      <label><span class="sr">${esc(home.formName)}</span><input name="nombre" type="text" placeholder="${esc(home.formName)}" autocomplete="name" maxlength="120" required${e('home.formName')}></label>
      <label><span class="sr">${esc(home.formEmail)}</span><input name="email" type="email" placeholder="${esc(home.formEmail)}" autocomplete="email" maxlength="200" required${e('home.formEmail')}></label>
      <label><span class="sr">${esc(home.formMessage)}</span><textarea name="mensaje" placeholder="${esc(home.formMessage)}" maxlength="5000" required${e('home.formMessage')}></textarea></label>
      <div class="hp" aria-hidden="true"><label>No rellenar<input name="web" tabindex="-1" autocomplete="off"></label></div>
      <button type="submit"><i class="fill"></i>${T('span', 'home.formButton', home.formButton, 'lbl')}<svg class="go" viewBox="0 0 16 16" aria-hidden="true"><g transform="translate(.524 3.31)" fill="none" stroke="currentColor" stroke-width=".85" stroke-miterlimit="10"><path d="M14.713 4.837H0"/><path d="M9.979 0l4.936 4.8-4.936 4.8"/></g></svg><i class="spin"></i></button>
      <p class="form-msg" role="status" aria-live="polite"></p>
    </form>
  </div>
  <div class="contact-img">${img(home.contactImage, { sizes: '(max-width: 809.98px) 100vw, 710px', path: 'home.contactImage' })}<i class="cover"></i></div>
</section>
</main>
${foot()}`,
  });

  const card = (href, image, imgPath, title, titlePath, sub, subPath, item, kind) => `
<div class="card${item.hidden ? ' is-hidden' : ''}"${edit ? ` data-item="${kind}:${item.id}"` : ''}><a href="${esc(edit ? `${href}?editar` : href)}">
  <div class="card-img">${img(image, { sizes: '(max-width: 809.98px) 100vw, 1120px', alt: title, path: imgPath })}<i></i></div>
  ${T('h3', titlePath, title)}${sub || edit ? T('p', subPath, sub) : ''}</a></div>`;

  const listing = () => page({
    title: `Proyectos | ${site.title}`, path: '/proyectos', cls: 'list', body: `${nav()}
<main id="contenido"><h1 class="sr">Proyectos</h1><span id="seccion-inicio"></span>
${categories.map((c) => {
    const items = projects.filter((p) => p.category === c.id && (edit || (p.listed && !p.hidden)));
    if (!items.length && !edit) return '';
    return `<section id="${esc(c.anchor)}" class="group"><div>${T('h2', `categories.${c.id}.listTitle`, c.listTitle)}
${items.map((p) => card(projectPath(p), p.cover, `projects.${p.id}.cover`, p.listTitle, `projects.${p.id}.listTitle`, p.place, `projects.${p.id}.place`, { ...p, hidden: p.hidden || !p.listed }, 'projects')).join('')}
${edit ? `<button type="button" class="ed-add" data-new="projects" data-category="${c.id}">+ Nuevo proyecto en ${esc(c.listTitle)}</button>` : ''}</div></section>`;
  }).join('\n')}
</main>${foot()}`,
  });

  const projectPage = (p) => {
    const base = `projects.${p.id}`;
    const alt = `${p.title.replace(/\s+/g, ' ')}, proyecto de interiorismo de ARM Studio`;
    const next = projects.find((x) => x.id === p.next && visible(x));
    const rows = [];
    let i = 0;
    for (let r = 0; i < p.gallery.length; r += 1) {
      const n = p.rows[r] ?? 2;
      rows.push({ n, items: p.gallery.slice(i, i + n).map((g, k) => ({ g, k: i + k })) });
      i += n;
    }
    const pic = (list, g, k, sizes) => `<div class="pic${moved(g)}"${shift(g)}${edit ? ` data-list="${base}.${list}" data-index="${k}"` : ''}>${img(g, { sizes, alt })}</div>`;
    return page({
      title: `${p.title.replace(/\s+/g, ' ')} | ${site.title}`, path: projectPath(p), cls: 'project', image: p.hero,
      description: p.text.length > 60 ? p.text.replace(/\s+/g, ' ') : site.description,
      body: `${nav()}
<main id="contenido">
<div class="hero phero">${img(p.hero, { eager: true, alt, path: `${base}.hero` })}</div>
<section class="services"><div class="cols${flip(p.flip)}">
  <div class="side details">
    <div class="intro">${T('h1', `${base}.title`, p.title)}${p.text || edit ? T('p', `${base}.text`, p.text) : ''}</div>
    <dl${edit ? ` data-facts="${base}.facts"` : ''}>${p.facts.map((f, k) => `<div${edit ? ` data-fact="${k}"` : ''}><dt class="t">${esc(f.label)}</dt><dd class="t">${f.link && !edit ? `<a href="${esc(f.link)}" target="_blank" rel="noopener">${esc(f.value)}</a>` : esc(f.value)}</dd></div>`).join('')}</dl>
  </div>
  <div class="right"><div class="right-in photos">
    <div class="service-text">${T('h2', `${base}.sectionTitle`, p.sectionTitle)}${T('p', `${base}.sectionText`, p.sectionText)}</div>
    ${p.photos.map((g, k) => pic('photos', g, k, '(max-width: 809.98px) 100vw, 710px')).join('\n    ')}
    ${edit ? `<button type="button" class="ed-add" data-add="${base}.photos">+ Añadir fotos aquí</button>` : ''}
  </div></div>
</div>
${next ? `<div class="next"><p>SIGUIENTE PROYECTO:</p><a href="${esc(projectPath(next))}">${esc(next.listTitle)}</a></div>` : ''}
</section>
${rows.length || edit ? `<section class="gallery tab${p.tabletCols}">
${rows.map((r) => `<div class="row r${r.n}">${r.items.map(({ g, k }) => pic('gallery', g, k, r.n === 1 ? '100vw' : r.n === 2 ? '(max-width: 1199.98px) 100vw, 690px' : '(max-width: 1199.98px) 100vw, 400px')).join('')}</div>`).join('\n')}
${edit ? `<button type="button" class="ed-add" data-add="${base}.gallery">+ Añadir fotos a la galería</button>` : ''}</section>` : ''}
</main>${foot()}`,
    });
  };

  const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const day = (d) => { const [y, m, n] = d.split('-').map(Number); return `${n} de ${MONTHS[m - 1]} de ${y}`; };

  const postsPage = () => {
    const items = posts.filter(visible).sort((a, b) => b.date.localeCompare(a.date));
    return page({
      title: `Publicaciones | ${site.title}`, path: '/publicaciones/', cls: 'list', body: `${nav()}
<main id="contenido"><section class="group"><div>${T('h1', 'blog.title', blog.title)}
${items.map((p) => card(postPath(p), p.cover, `posts.${p.id}.cover`, p.title, `posts.${p.id}.title`, p.excerpt, `posts.${p.id}.excerpt`, p, 'posts')).join('') || '<p class="none">Todavía no hay publicaciones.</p>'}
${edit ? '<button type="button" class="ed-add" data-new="posts">+ Nueva publicación</button>' : ''}</div></section></main>${foot()}`,
    });
  };

  const postPage = (p) => {
    const base = `posts.${p.id}`;
    return page({
      title: `${p.title} | ${site.title}`, path: postPath(p), cls: 'project post', image: p.cover, description: p.excerpt || site.description,
      body: `${nav()}
<main id="contenido"><div class="hero phero">${img(p.cover, { eager: true, alt: p.title, path: `${base}.cover` })}</div>
<article class="post-body"><time datetime="${esc(p.date)}">${esc(day(p.date))}</time>${T('h1', `${base}.title`, p.title)}${T('p', `${base}.text`, p.text)}
${p.photos.map((g, k) => `<div class="pic${moved(g)}"${shift(g)}${edit ? ` data-list="${base}.photos" data-index="${k}"` : ''}>${img(g, { sizes: '(max-width: 900px) 100vw, 900px', alt: p.title })}</div>`).join('')}
${edit ? `<button type="button" class="ed-add" data-add="${base}.photos">+ Añadir fotos aquí</button>` : ''}</article></main>${foot()}`,
    });
  };

  const notFound = () => page({
    title: `Página no encontrada | ${site.title}`, path: '/', cls: 'missing', status: '404', body: `${nav()}
<main id="contenido"><h1>No encontramos esta página</h1><p>Puede que la dirección haya cambiado.</p><a href="/proyectos">Ver proyectos</a></main>${foot()}`,
  });

  /** Todas las páginas públicas: {ruta del archivo: contenido}. GitHub Pages sirve /x desde x.html. */
  const files = () => {
    const shown = projects.filter(visible);
    const news = postsOn ? posts.filter(visible) : [];
    const paths = ['/', '/proyectos', ...shown.map(projectPath), ...(postsOn ? ['/publicaciones/', ...news.map(postPath)] : [])];
    return {
      'index.html': homePage(),
      'proyectos.html': listing(),
      '404.html': notFound(),
      ...Object.fromEntries(shown.map((p) => [`${projectPath(p).slice(1)}.html`, projectPage(p)])),
      ...(postsOn ? { 'publicaciones/index.html': postsPage(), ...Object.fromEntries(news.map((p) => [`${postPath(p).slice(1)}.html`, postPage(p)])) } : {}),
      'robots.txt': `User-agent: *\nAllow: /\nDisallow: ${base}/panel/\n\nSitemap: ${origin}/sitemap.xml\n`,
      'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((p) => `<url><loc>${esc(origin + encodeURI(p))}</loc></url>`).join('\n')}\n</urlset>\n`,
    };
  };

  /** Página de una ruta de la web, para el editor. */
  const pageAt = (path) => {
    if (path === '/') return homePage();
    if (path === '/proyectos') return listing();
    if (path === '/publicaciones') return postsPage();
    const project = projects.find((p) => projectPath(p) === path && visible(p));
    const post = posts.find((p) => postPath(p) === path && visible(p));
    return project ? projectPage(project) : post ? postPage(post) : notFound();
  };

  return { files, pageAt };
}
return { esc, fileUrl, projectPath, postPath, createRenderer };
})();

// ---- google/servidor.js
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
