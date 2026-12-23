// Operaciones sobre el contenido y validación de cada campo editable.
import crypto from 'node:crypto';
import { ROLES } from '../public/look.js';

export class ContentError extends Error {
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
export function applyChanges(content, media, changes, fonts = {}) {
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
export const fontInUse = (content, id) =>
  Object.values(content.style.roles).includes(id) || Object.values(content.style.items).some((x) => x.font === id);

export const slugify = (s) =>
  String(s).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80);

function uniqueSlug(base, taken) {
  let slug = base || 'sin-titulo';
  for (let i = 2; taken.has(slug); i += 1) slug = `${base || 'sin-titulo'}-${i}`;
  return slug;
}

export function createProject(content, media, input) {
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

export function createPost(content, media, input) {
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

export function removeItem(content, collection, id) {
  const next = structuredClone(content);
  const i = next[collection].findIndex((x) => x.id === id);
  if (i < 0) throw new ContentError('Ese elemento ya no existe.', 404);
  const [item] = next[collection].splice(i, 1);
  if (collection === 'projects') next.projects.forEach((p) => { if (p.next === id) p.next = ''; });
  for (const key of Object.keys(next.style.items)) if (key.startsWith(`${collection}.${id}.`)) delete next.style.items[key];
  return { next, item };
}

/** Mueve un proyecto una posición dentro de su categoría (dir = -1 | 1). */
export function moveProject(content, id, dir) {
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
