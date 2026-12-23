// Editor visual: se trabaja sobre la propia web, con doble clic en textos y fotos.
import { api, ask, dialog, field, fileUrl, h, inEditor, library, mediaUrl, newPost, newProject, pickFiles, toast, uploadAll } from '/panel/common.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const { content, media } = JSON.parse($('#editor-data').textContent);
const saved = structuredClone(content);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Contenido por ruta: "home.quote" o "projects.<id>.title" ---------------
function slot(root, path) {
  const [a, b, c] = path.split('.');
  return c === undefined ? [root[a], b] : [root[a].find((x) => x.id === b), c];
}
const get = (path, root = content) => { const [o, k] = slot(root, path); return o?.[k]; };
const dirty = new Set();
const past = [];
const future = [];

function put(path, value) {
  const [o, k] = slot(content, path);
  o[k] = structuredClone(value);
  if (same(value, get(path, saved))) dirty.delete(path);
  else dirty.add(path);
  render(path);
}
/** Aplica cambios {ruta: valor} como un solo paso de deshacer. */
function change(values) {
  const step = Object.entries(values).filter(([p, v]) => !same(get(p), v)).map(([path, to]) => ({ path, from: structuredClone(get(path)), to: structuredClone(to) }));
  if (!step.length) return;
  step.forEach((s) => put(s.path, s.to));
  past.push(step);
  future.length = 0;
  drawBar();
}
function travel(from, to, key) {
  const step = from.pop();
  if (!step) return;
  step.forEach((s) => put(s.path, s[key]));
  to.push(step);
  drawBar();
}
const undo = () => travel(past, future, 'from');
const redo = () => travel(future, past, 'to');

// Pintar los cambios en la página -----------------------------------------
function paintImg(img, value) {
  const m = media[value?.id];
  if (!m) return;
  const url = (s) => fileUrl(value.id, s, m.ext);
  img.classList.remove('ph');
  img.srcset = m.sizes.map((s) => `${url(s)} ${s}w`).join(', ');
  img.src = url(m.sizes.at(-1));
  img.width = m.w;
  img.height = m.h;
  img.style.objectPosition = value.pos ?? '';
}
const pic = (list, value, k) => {
  const el = h('div', { class: 'pic', 'data-list': list, 'data-index': k, tabindex: 0, role: 'button', 'aria-label': `Foto ${k + 1}` }, h('img', { alt: value.alt ?? '', draggable: 'false' }));
  el.firstChild.sizes = '(max-width: 809.98px) 100vw, 710px';
  paintImg(el.firstChild, value);
  return el;
};
function renderList(path) {
  const add = $(`[data-add="${path}"]`);
  if (!add) return;
  const value = get(path);
  hideTools();
  if (!path.endsWith('.gallery')) {
    $$(`.pic[data-list="${path}"]`).forEach((x) => x.remove());
    add.before(...value.map((v, k) => pic(path, v, k)));
    return;
  }
  $$('.row', add.parentElement).forEach((x) => x.remove());
  const rows = get(path.replace(/gallery$/, 'rows'));
  for (let i = 0, r = 0; i < value.length; r += 1) {
    const n = rows[r] ?? 2;
    add.before(h('div', { class: `row r${n}` }, value.slice(i, i + n).map((v, k) => pic(path, v, i + k))));
    i += n;
  }
}
function render(path) {
  const value = get(path);
  if (/\.(photos|gallery)$/.test(path)) return renderList(path);
  if (path.endsWith('.facts')) {
    const dl = $(`[data-facts="${path}"]`);
    if (dl) dl.replaceChildren(...value.map((f) => h('div', {}, h('dt', { class: 't' }, f.label), h('dd', { class: 't' }, f.value))));
    return undefined;
  }
  if (/\.(hidden|listed)$/.test(path)) {
    const [kind, id] = path.split('.');
    const item = content[kind].find((x) => x.id === id);
    $(`[data-item="${kind}:${id}"]`)?.classList.toggle('is-hidden', item.hidden || item.listed === false);
    hideTools();
    return undefined;
  }
  $$(`[data-e="${path}"]`).forEach((el) => {
    if (el.tagName === 'IMG') paintImg(el, value);
    else if ('placeholder' in el) el.placeholder = value;
    else if (!el.isContentEditable) el.textContent = value;
  });
  return undefined;
}

// Textos -------------------------------------------------------------------
let editing = null;
const textOf = (node) => [...node.childNodes].map((n) => {
  if (n.nodeType === 3) return n.data;
  if (n.nodeName === 'BR') return n.nextSibling ? '\n' : '';
  return `${n.previousSibling && n.nodeName === 'DIV' ? '\n' : ''}${textOf(n)}`;
}).join('');

function editText(el) {
  if (editing === el) return;
  editing?.blur();
  const path = el.dataset.e;
  if ('placeholder' in el || el.closest('button')) {
    const input = h('input', { value: get(path), maxlength: 300 });
    dialog({ title: 'Cambiar el texto', action: 'Aplicar', body: field('Texto', input), submit: () => { change({ [path]: input.value }); } });
    return;
  }
  hideTools();
  editing = el;
  el.setAttribute('contenteditable', 'plaintext-only');
  if (el.contentEditable !== 'plaintext-only') el.setAttribute('contenteditable', 'true');
  el.focus();
  const range = document.createRange();
  range.selectNodeContents(el);
  if (el.textContent.length > 60) range.collapse(false);
  getSelection().removeAllRanges();
  getSelection().addRange(range);
  let cancelled = false;
  const multiline = el.tagName === 'P';
  const onKey = (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Escape') { cancelled = true; el.blur(); }
    if (ev.key === 'Enter' && (!multiline || ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); el.blur(); }
  };
  const onPaste = (ev) => {
    ev.preventDefault();
    const text = ev.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n');
    document.execCommand('insertText', false, multiline ? text : text.replace(/\s*\n\s*/g, ' '));
  };
  el.addEventListener('keydown', onKey);
  el.addEventListener('paste', onPaste);
  el.addEventListener('blur', () => {
    el.removeEventListener('keydown', onKey);
    el.removeEventListener('paste', onPaste);
    const value = textOf(el).replace(/\u00a0/g, ' ').replace(/\n$/, '');
    el.removeAttribute('contenteditable');
    editing = null;
    getSelection().removeAllRanges();
    if (cancelled || value === get(path)) el.textContent = get(path);
    else change({ [path]: value });
    drawBar();
  }, { once: true });
  drawBar();
}

function editFacts(path) {
  const list = h('div', { style: 'display:grid;gap:14px' });
  const row = (f) => {
    const el = h('div', { class: 'fact' }, field('Dato', h('input', { value: f.label, maxlength: 120 })), field('Valor', h('input', { value: f.value, maxlength: 600 })),
      h('button', { type: 'button', class: 'danger', style: 'margin-top:27px', 'aria-label': 'Quitar este dato', onclick: () => el.remove() }, '×'));
    el.link = f.link;
    el.was = f.value;
    return el;
  };
  list.append(...get(path).map(row));
  dialog({
    title: 'Datos del proyecto', action: 'Aplicar',
    body: [list, h('button', { type: 'button', onclick: () => { list.append(row({ label: '', value: '', link: '' })); list.lastChild.querySelector('input').focus(); } }, 'Añadir dato')],
    submit: () => {
      const value = [...list.children].map((el) => {
        const [label, v] = $$('input', el).map((i) => i.value.trim());
        // El enlace (por ejemplo al mapa) deja de valer si cambia el dato.
        return { label, value: v, link: v === el.was ? el.link ?? '' : '' };
      }).filter((f) => f.label || f.value);
      change({ [path]: value });
    },
  });
}

// Fotos --------------------------------------------------------------------
/** Referencia a una foto suelta o a la posición k de una lista. */
const photoRef = (el) => {
  const box = el.closest('.pic[data-list]');
  if (box) {
    const { list } = box.dataset;
    const k = Number(box.dataset.index);
    return { list, k, get: () => get(list)[k], set: (v) => change({ [list]: get(list).with(k, v) }) };
  }
  const img = el.closest('img[data-e]');
  return img && { get: () => get(img.dataset.e), set: (v) => change({ [img.dataset.e]: v }) };
};
async function upload(files) {
  if (!files.length) return [];
  try {
    return await uploadAll(files, media, (t) => { busy = t; drawBar(); });
  } catch (err) {
    toast(err.message, true);
    return [];
  } finally {
    busy = '';
    drawBar();
  }
}
async function replacePhoto(ref) {
  const [image] = await upload(await pickFiles(false));
  if (image) ref.set(image);
}
async function addPhotos(path, files) {
  const images = await upload(files);
  if (images.length) change({ [path]: [...get(path), ...images] });
}

async function editPhoto(ref) {
  let value = { ...ref.get() };
  const img = h('img', { alt: '', draggable: 'false' });
  const dot = h('i');
  const frame = h('div', { class: 'frame', role: 'img', 'aria-label': 'Foto. Toca el punto más importante' }, img, dot);
  const alt = h('input', { value: value.alt ?? '', maxlength: 300 });
  const box = () => {
    const m = media[value.id];
    const s = Math.min(frame.clientWidth / m.w, frame.clientHeight / m.h);
    return { w: m.w * s, h: m.h * s, x: (frame.clientWidth - m.w * s) / 2, y: (frame.clientHeight - m.h * s) / 2 };
  };
  const draw = () => {
    if (!media[value.id]) return;
    img.src = mediaUrl(media, value.id, 1024);
    const [x, y] = (value.pos ?? '50% 50%').split(' ').map(parseFloat);
    const b = box();
    dot.style.left = `${b.x + (b.w * x) / 100}px`;
    dot.style.top = `${b.y + (b.h * y) / 100}px`;
  };
  const point = (ev) => {
    if (ev.type === 'pointermove' && !ev.buttons) return;
    const r = frame.getBoundingClientRect();
    const b = box();
    const pc = (v, size) => Math.round(Math.min(100, Math.max(0, (v / size) * 100)));
    value.pos = `${pc(ev.clientX - r.left - b.x, b.w)}% ${pc(ev.clientY - r.top - b.y, b.h)}%`;
    draw();
  };
  frame.addEventListener('pointerdown', (ev) => { frame.setPointerCapture(ev.pointerId); point(ev); });
  frame.addEventListener('pointermove', point);
  const swap = (images) => { if (images?.[0]) { value = { id: images[0].id }; draw(); } };
  const done = dialog({
    title: 'Foto', wide: true, action: 'Aplicar',
    body: [
      frame, h('p', { class: 'hint' }, 'Toca el punto más importante de la foto: siempre quedará a la vista cuando se recorte.'),
      h('div', { style: 'display:flex;flex-wrap:wrap;gap:8px' },
        h('button', { type: 'button', onclick: async () => swap(await upload(await pickFiles(false))) }, 'Subir otra foto'),
        h('button', { type: 'button', onclick: async () => swap(await library(media)) }, 'Elegir una ya subida')),
      field('Descripción de la foto (opcional)', alt, 'Ayuda a Google y a las personas que no ven la imagen.'),
    ],
    submit: () => {
      if (alt.value.trim()) value.alt = alt.value.trim();
      else delete value.alt;
      ref.set(value);
    },
  });
  requestAnimationFrame(draw);
  await done;
}

// Barra flotante sobre la foto o el proyecto señalado ---------------------
const tools = h('div', { class: 'ui ed-tools', role: 'toolbar', 'aria-label': 'Acciones', hidden: true });
let toolsFor = null;
function hideTools() {
  tools.hidden = true;
  toolsFor = null;
}
const tool = (label, onclick, props = {}) => h('button', { type: 'button', onclick, ...props }, label);

function showTools(el) {
  if (!el || toolsFor === el || editing) return;
  const target = el.matches('.card') ? el.querySelector('.card-img') : el;
  let buttons;
  if (el.matches('.card')) {
    const [kind, id] = el.dataset.item.split(':');
    const item = content[kind].find((x) => x.id === id);
    const off = item.hidden || item.listed === false;
    const ref = { get: () => get(`${kind}.${id}.cover`), set: (v) => change({ [`${kind}.${id}.cover`]: v }) };
    const near = (dir) => { const s = dir < 0 ? el.previousElementSibling : el.nextElementSibling; return s?.matches('.card') ? s : null; };
    buttons = [
      tool('Abrir', () => go($('a', el).getAttribute('href'))),
      tool('Cambiar foto', () => editPhoto(ref)),
      kind === 'projects' && near(-1) && tool('↑', () => move(el, id, -1, near(-1)), { title: 'Subir', 'aria-label': 'Subir' }),
      kind === 'projects' && near(1) && tool('↓', () => move(el, id, 1, near(1)), { title: 'Bajar', 'aria-label': 'Bajar' }),
      tool(off ? 'Mostrar' : 'Ocultar', () => change({ [`${kind}.${id}.hidden`]: !off, ...(off && kind === 'projects' ? { [`${kind}.${id}.listed`]: true } : {}) })),
      tool('Borrar', () => remove(kind, item, el), { class: 'danger' }),
    ];
  } else {
    const ref = photoRef(el);
    buttons = [tool('Cambiar', () => replacePhoto(ref)), tool('Encuadrar', () => editPhoto(ref))];
    if (ref.list) {
      const { list, k } = ref;
      const items = get(list);
      const swap = (j) => { const next = [...items]; [next[k], next[j]] = [next[j], next[k]]; change({ [list]: next }); };
      buttons.push(k > 0 && tool('←', () => swap(k - 1), { title: 'Mover antes', 'aria-label': 'Mover antes' }),
        k < items.length - 1 && tool('→', () => swap(k + 1), { title: 'Mover después', 'aria-label': 'Mover después' }),
        tool('Quitar', () => { change({ [list]: items.toSpliced(k, 1) }); toast('Foto quitada. Puedes deshacerlo.'); }, { class: 'danger' }));
    }
  }
  toolsFor = el;
  tools.replaceChildren(...buttons.filter(Boolean));
  tools.hidden = false;
  const r = target.getBoundingClientRect();
  // Si la foto empieza por encima de la pantalla, la barra se queda a la vista.
  const top = Math.max(r.top, 0) + scrollY + 10;
  tools.style.top = `${top}px`;
  tools.style.left = `${Math.max(8, r.right + scrollX - tools.offsetWidth - 10)}px`;
}

async function run(fn) {
  try {
    return await fn();
  } catch (err) {
    toast(err.status === 401 ? 'Tu sesión ha terminado. Entra en el panel en otra pestaña y vuelve a intentarlo aquí.' : err.message, true);
    return null;
  }
}
const move = (el, id, dir, other) => run(async () => {
  await api('POST', `projects/${id}/move`, { dir });
  if (dir < 0) other.before(el); else other.after(el);
  hideTools();
  toast('Orden guardado.');
});
const remove = (kind, item, el) => run(async () => {
  const name = item.listTitle || item.title;
  if (!(await ask(`¿Borrar «${name}»?`, 'Dejará de estar en la web y en el editor. Un administrador puede recuperarlo desde Copias. Si solo quieres retirarlo un tiempo, usa Ocultar.', `Borrar ${kind === 'projects' ? 'proyecto' : 'publicación'}`, true))) return;
  await api('DELETE', `${kind}/${item.id}`);
  [...dirty].filter((p) => p.startsWith(`${kind}.${item.id}.`)).forEach((p) => dirty.delete(p));
  for (const steps of [past, future]) steps.length = 0;
  hideTools();
  toast('Borrado.');
  if (el) { el.remove(); drawBar(); } else { dirty.clear(); location.href = kind === 'projects' ? '/proyectos?editar' : '/publicaciones?editar'; }
});

// Proyecto o publicación abiertos ------------------------------------------
const here = decodeURIComponent(location.pathname).normalize('NFC');
const project = content.projects.find((p) => p.path === here);
const post = content.posts.find((p) => `/publicaciones/${p.slug}` === here);

function pageSettings() {
  const item = project ?? post;
  const kind = project ? 'projects' : 'posts';
  const base = `${kind}.${item.id}`;
  const shown = h('input', { type: 'checkbox', checked: !item.hidden });
  const listed = project && h('input', { type: 'checkbox', checked: item.listed });
  const cat = project && h('select', {}, content.categories.map((c) => h('option', { value: c.id }, c.listTitle)));
  if (cat) cat.value = item.category;
  const next = project && h('select', {}, h('option', { value: '' }, 'Ninguno'), content.projects.filter((p) => p !== item).map((p) => h('option', { value: p.id }, p.listTitle || p.title)));
  if (next) next.value = item.next || '';
  const date = post && h('input', { type: 'date', value: item.date });
  dialog({
    title: project ? 'Ajustes del proyecto' : 'Ajustes de la publicación', action: 'Aplicar', extra: [['Borrar…', 'remove', 'danger']],
    body: [
      h('label', { class: 'check' }, shown, 'Visible en la web'),
      project && h('label', { class: 'check' }, listed, 'Aparece en la página Proyectos'),
      cat && field('Categoría', cat), next && field('Siguiente proyecto', next, 'Enlace al final de la página.'), date && field('Fecha', date),
    ],
    submit: () => {
      change({
        [`${base}.hidden`]: !shown.checked,
        ...(project ? { [`${base}.listed`]: listed.checked, [`${base}.category`]: cat.value, [`${base}.next`]: next.value } : { [`${base}.date`]: date.value }),
      });
    },
  }).then((r) => { if (r === 'remove') remove(kind, item); });
}

// Barra inferior ------------------------------------------------------------
const hint = matchMedia('(pointer: coarse)').matches ? 'Toca un texto o una foto para cambiarlos' : 'Doble clic en un texto o una foto para cambiarlos';
let busy = '';
let saving = false;
const state = h('span', { class: 'state', role: 'status' });
const saveBtn = tool('Guardar', () => save(), { class: 'main' });
const undoBtn = tool('↶', undo, { class: 'sq', title: 'Deshacer (Ctrl+Z)', 'aria-label': 'Deshacer' });
const redoBtn = tool('↷', redo, { class: 'sq', title: 'Rehacer (Ctrl+Mayús+Z)', 'aria-label': 'Rehacer' });
const pages = h('select', { 'aria-label': 'Página que estás editando', onchange: () => go(pages.value).then((left) => { if (!left) pages.value = `${here}?editar`; }) },
  h('option', { value: '/?editar' }, 'Inicio'), h('option', { value: '/proyectos?editar' }, 'Proyectos'), h('option', { value: '/publicaciones?editar' }, 'Publicaciones'),
  content.categories.map((c) => {
    const items = content.projects.filter((p) => p.category === c.id);
    return items.length ? h('optgroup', { label: c.listTitle }, items.map((p) => h('option', { value: `${p.path}?editar` }, p.listTitle || p.title))) : null;
  }),
  content.posts.length ? h('optgroup', { label: 'Publicaciones' }, content.posts.map((p) => h('option', { value: `/publicaciones/${p.slug}?editar` }, p.title))) : null);
pages.value = `${here}?editar`;
const bar = h('div', { class: 'ui ed-bar', role: 'region', 'aria-label': 'Editor' },
  tool('Panel', () => go('/panel')), pages, (project || post) && tool('Ajustes', pageSettings), undoBtn, redoBtn,
  state, tool('Ver la web', () => go(encodeURI(here)), { class: 'wide-only' }), saveBtn);

function drawBar() {
  const n = dirty.size;
  undoBtn.disabled = !past.length;
  redoBtn.disabled = !future.length;
  saveBtn.disabled = saving || Boolean(busy) || (!n && !editing);
  state.textContent = busy || (saving ? 'Guardando…' : editing ? 'Escribiendo. Pulsa fuera para terminar.' : n ? `${n} ${n === 1 ? 'cambio' : 'cambios'} sin guardar` : hint);
  state.classList.toggle('on', Boolean(n || busy || editing));
}

async function save() {
  editing?.blur();
  if (saving || !dirty.size) return true;
  saving = true;
  drawBar();
  const paths = [...dirty];
  const changes = paths.map((path) => ({ path, value: get(path), prev: get(path, saved) }));
  try {
    await api('POST', 'changes', { changes });
    changes.forEach(({ path, value }) => {
      const [o, k] = slot(saved, path);
      o[k] = structuredClone(value);
      if (same(get(path), value)) dirty.delete(path);
    });
    toast('Guardado. Ya se ve en la web.');
    return true;
  } catch (err) {
    toast(err.status === 401 ? 'Tu sesión ha terminado. Entra en el panel en otra pestaña y vuelve a pulsar Guardar aquí.' : err.message, true);
    return false;
  } finally {
    saving = false;
    drawBar();
  }
}

/** Resuelve los cambios pendientes antes de salir. Devuelve false si se queda. */
async function settle() {
  editing?.blur();
  if (!dirty.size) return true;
  const r = await dialog({
    title: 'Tienes cambios sin guardar', body: h('p', {}, 'Guárdalos antes de seguir o descártalos.'), action: 'Guardar y seguir',
    extra: [['Descartar', 'drop', 'danger']],
  });
  if (r === 'drop') {
    [...dirty].forEach((p) => put(p, get(p, saved)));
    past.length = 0;
    future.length = 0;
    drawBar();
    return true;
  }
  return r ? save() : false;
}
async function go(url) {
  if (!(await settle())) return false;
  location.href = url;
  return true;
}
addEventListener('beforeunload', (ev) => { if (dirty.size || editing || busy) ev.preventDefault(); });

// Gestos ---------------------------------------------------------------------
const inUi = (t) => t.closest('.ui,.toasts');
function openEditor(t) {
  const facts = t.closest('[data-facts]');
  if (facts) return editFacts(facts.dataset.facts);
  const text = t.closest('[data-e]:not(img)');
  if (text) return editText(text);
  const ref = photoRef(t);
  return ref && editPhoto(ref);
}
document.addEventListener('dblclick', (ev) => {
  if (inUi(ev.target) || ev.target.closest('.ed-add') || ev.target.isContentEditable) return;
  ev.preventDefault();
  openEditor(ev.target);
});
let touch = false;
document.addEventListener('pointerdown', (ev) => { touch = ev.pointerType === 'touch'; }, true);
document.addEventListener('click', async (ev) => {
  const t = ev.target;
  if (inUi(t)) return;
  const add = t.closest('.ed-add');
  if (add) {
    if (add.dataset.add) return addPhotos(add.dataset.add, await pickFiles());
    if (!(await settle())) return undefined;
    const r = await (add.dataset.new === 'posts' ? newPost(media) : newProject(content, media, add.dataset.category));
    if (r) location.href = inEditor(r.path);
    return undefined;
  }
  if (t.closest('a,button,label')) ev.preventDefault();
  if (t.closest('.burger')) return $('.nav').classList.toggle('is-open');
  // En el móvil basta un toque para escribir; en las fotos aparecen sus acciones.
  if (touch && t.closest('[data-e]:not(img),[data-facts]') && !t.isContentEditable) return openEditor(t);
  if (touch) showTools(holder(t));
  return undefined;
}, true);
const holder = (t) => t.closest?.('.card[data-item],.pic[data-list]') ?? t.closest?.('img[data-e]');
document.addEventListener('pointermove', (ev) => {
  if (ev.pointerType === 'touch' || tools.contains(ev.target)) return;
  const el = holder(ev.target);
  if (el) showTools(el);
  else if (toolsFor) hideTools();
});
document.addEventListener('focusin', (ev) => { if (ev.target.matches?.(':focus-visible') && !inUi(ev.target)) { const el = holder(ev.target); if (el) showTools(el); } });
document.addEventListener('keydown', (ev) => {
  if (ev.target.closest?.('dialog')) return;
  const mod = ev.ctrlKey || ev.metaKey;
  const key = ev.key.toLowerCase();
  if (mod && key === 's') { ev.preventDefault(); save(); } else if (mod && key === 'z') { ev.preventDefault(); if (ev.shiftKey) redo(); else undo(); } else if (mod && key === 'y') { ev.preventDefault(); redo(); } else if (ev.key === 'Enter' && !inUi(ev.target) && !ev.target.closest('.ed-add') && !ev.target.isContentEditable) {
    ev.preventDefault();
    openEditor(ev.target);
  } else if (ev.key === 'Escape') hideTools();
});

// Soltar fotos del ordenador encima de una foto (la cambia) o de una lista (las añade).
const dropTarget = (t) => t.closest?.('.pic[data-list],img[data-e],[data-add]') ?? t.closest?.('.card,.hero,.shot')?.querySelector('img[data-e]');
let over = null;
const mark = (el) => { over?.classList.remove('drag-over'); over = el; over?.classList.add('drag-over'); };
document.addEventListener('dragover', (ev) => {
  if (!ev.dataTransfer.types.includes('Files') || inUi(ev.target)) return;
  ev.preventDefault();
  mark(dropTarget(ev.target));
});
document.addEventListener('drop', async (ev) => {
  if (inUi(ev.target)) return;
  ev.preventDefault();
  const el = over;
  mark(null);
  const files = [...ev.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
  if (!el || !files.length) return;
  if (el.dataset.add) return void addPhotos(el.dataset.add, files);
  const ref = photoRef(el);
  const [image] = await upload(files.slice(0, 1));
  if (image) ref.set(image);
});

// Preparar la página
document.body.append(tools, bar);
$$('a,img').forEach((el) => { el.draggable = false; });
$$('main a,header a,footer a').forEach((a) => a.setAttribute('tabindex', -1));
$$('[data-e]:not(input,textarea),.pic[data-list],[data-facts]').forEach((el) => {
  el.tabIndex = 0;
  if (el.matches('.pic,img')) { el.setAttribute('role', 'button'); if (el.matches('.pic')) el.setAttribute('aria-label', `Foto ${Number(el.dataset.index) + 1}`); }
});
drawBar();
