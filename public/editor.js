// Editor visual: se trabaja sobre la propia web, con doble clic en textos y fotos.
import { ROLES, faceCss, family, itemStyle, rolesCss } from '/look.js';
import { addFont, api, ask, dialog, field, fileUrl, h, inEditor, library, mediaUrl, newPost, newProject, pickFiles, toast, uploadAll } from '/panel/common.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const { content, media, fonts } = JSON.parse($('#editor-data').textContent);
const saved = structuredClone(content);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Contenido por ruta: "home.quote" o "projects.<id>.title" ---------------
function slot(root, path) {
  if (path.startsWith('style.')) {
    const [, group, ...key] = path.split('.');
    return [root.style[group], key.join('.')];
  }
  const [a, b, c] = path.split('.');
  return c === undefined ? [root[a], b] : [root[a].find((x) => x.id === b), c];
}
const get = (path, root = content) => { const [o, k] = slot(root, path); return o?.[k] ?? null; };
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
const MOVABLE = '.about-img,.pic';
function place(el, { x = 0, y = 0 }) {
  el.classList.toggle('mv', Boolean(x || y));
  el.style.setProperty('--x', `${x}px`);
  el.style.setProperty('--y', `${y}px`);
}
const paintFonts = () => { $('#look').textContent = Object.values(fonts).map(faceCss).join('') + rolesCss(content.style.roles, fonts); };
function renderStyle(path, value) {
  const [, group, ...rest] = path.split('.');
  const key = rest.join('.');
  if (group === 'roles') paintFonts();
  else if (group === 'flip') $({ about: '.about', services: '.home .cols', contact: '.contact' }[key])?.classList.toggle('flip', Boolean(value));
  else {
    $$(`[data-e="${key}"]`).forEach((el) => {
      if ('placeholder' in el) return;
      el.style.cssText = itemStyle(value, fonts);
      el.classList.toggle('mv', Boolean(value?.x || value?.y));
    });
  }
}
function paintImg(img, value) {
  const m = media[value?.id];
  if (!m) return;
  const box = img.closest(MOVABLE);
  if (box) place(box, value);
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
  if (path.startsWith('style.')) return renderStyle(path, value);
  if (path.endsWith('.rows')) return renderList(path.replace(/rows$/, 'gallery'));
  if (path.endsWith('.flip')) return void $('.cols').classList.toggle('flip', Boolean(value));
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
  showTextTools(el);
  let cancelled = false;
  const multiline = el.tagName === 'P';
  const onKey = (ev) => {
    ev.stopPropagation();
    if (ev.key === 'Escape') { cancelled = true; el.blur(); hideTextTools(); }
    if (ev.key === 'Enter' && (!multiline || ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); el.blur(); hideTextTools(); }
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

// Tipografía, alineación y posición de un texto ----------------------------
const fontOptions = (first) => [h('option', { value: '' }, first), ...Object.values(fonts).sort((a, b) => a.name.localeCompare(b.name)).map((f) => h('option', { value: f.id, style: `font-family:'${family(f)}'` }, f.name)), h('option', { value: '+' }, 'Añadir otra tipografía…')];
async function newFont() {
  const font = await addFont();
  if (!font) return null;
  fonts[font.id] = font;
  paintFonts();
  toast(`«${font.name}» añadida.`);
  return font.id;
}
/** Desplegable de tipografías. Elegir la última opción abre el diálogo para añadir una. */
function fontSelect(value, first, onpick, label) {
  let current = value ?? '';
  const select = h('select', { 'aria-label': label });
  const fill = () => { select.replaceChildren(...fontOptions(first)); select.value = current; };
  select.addEventListener('change', async () => {
    const id = select.value === '+' ? await newFont() : select.value;
    if (id === null) { select.value = current; return; }
    current = id;
    fill();
    onpick(id);
  });
  fill();
  return select;
}
const textTools = h('div', { class: 'ui ed-tools', role: 'toolbar', 'aria-label': 'Aspecto del texto', hidden: true });
let textFor = null;
function hideTextTools() {
  textTools.hidden = true;
  textFor = null;
}
function setLook(path, patch) {
  const next = Object.fromEntries(Object.entries({ ...get(`style.items.${path}`), ...patch }).filter(([, v]) => v));
  change({ [`style.items.${path}`]: Object.keys(next).length ? next : null });
}
function showTextTools(el) {
  const path = el.dataset.e;
  const now = get(`style.items.${path}`) ?? {};
  const free = el.matches('main :is(h1,h2,h3,p)') && !el.closest('a');
  const align = [['left', 'Izquierda'], ['center', 'Centro'], ['right', 'Derecha']].map(([v, label]) => tool('', () => {
    const on = get(`style.items.${path}`)?.align === v;
    setLook(path, { align: on ? '' : v });
    align.forEach((b) => b.setAttribute('aria-pressed', !on && b.dataset.v === v));
  }, { class: `al ${v}`, 'data-v': v, title: `Alinear: ${label.toLowerCase()}`, 'aria-label': `Alinear: ${label.toLowerCase()}`, 'aria-pressed': now.align === v ? 'true' : 'false' }));
  align.forEach((b) => b.append(h('i'), h('i'), h('i')));
  textTools.replaceChildren(...[
    fontSelect(now.font, 'Tipografía original', (id) => setLook(path, { font: id }), 'Tipografía de este texto'),
    ...(free ? align : []),
    free && innerWidth >= 810 && tool('Mover', () => startMove({ el, get: () => get(`style.items.${path}`) ?? {}, set: (p) => setLook(path, p) })),
    tool('Restablecer', () => { change({ [`style.items.${path}`]: null }); hideTextTools(); }, { title: 'Volver a la tipografía y la posición originales' }),
  ].filter(Boolean));
  textFor = el;
  textTools.hidden = false;
  const r = el.getBoundingClientRect();
  const height = textTools.offsetHeight;
  textTools.style.top = `${(r.top > height + 14 ? r.top - height - 12 : r.bottom + 12) + scrollY}px`;
  textTools.style.left = `${Math.max(8, Math.min(r.left, innerWidth - textTools.offsetWidth - 16)) + scrollX}px`;
}
document.addEventListener('pointerdown', (ev) => {
  if (textFor && !ev.target.closest('.ed-tools,dialog') && !textFor.contains(ev.target)) hideTextTools();
}, true);

// Mover un texto o una foto, a saltos de 10 píxeles ------------------------
let moving = null;
function startMove(target) {
  if (innerWidth < 1200) { toast('Para mover elementos usa una ventana de ordenador más ancha. En móvil y tableta se mantiene el orden.', true); return; }
  editing?.blur();
  hideTools();
  hideTextTools();
  moving?.end();
  const { el } = target;
  const clamp = (v) => Math.max(-600, Math.min(600, Math.round(v / 10) * 10));
  let { x = 0, y = 0 } = target.get();
  const show = () => place(el, { x, y });
  const commit = () => { show(); target.set({ x, y }); };
  const nudge = (dx, dy) => { x = clamp(x + dx); y = clamp(y + dy); commit(); };
  const arrow = (label, text, dx, dy) => tool(text, () => nudge(dx, dy), { class: 'sq', 'aria-label': label, title: label });
  const panel = h('div', { class: 'ui ed-move', role: 'toolbar', 'aria-label': 'Mover' }, h('span', {}, 'Arrastra o usa las flechas'),
    arrow('Izquierda', '←', -10, 0), arrow('Arriba', '↑', 0, -10), arrow('Abajo', '↓', 0, 10), arrow('Derecha', '→', 10, 0),
    tool('Volver a su sitio', () => { x = 0; y = 0; commit(); }), tool('Listo', () => moving?.end(), { class: 'main' }));
  let from = null;
  const down = (ev) => { ev.preventDefault(); from = { px: ev.clientX, py: ev.clientY, x, y }; el.setPointerCapture(ev.pointerId); };
  const drag = (ev) => { if (from) { x = clamp(from.x + ev.clientX - from.px); y = clamp(from.y + ev.clientY - from.py); show(); } };
  const up = () => { if (from) { from = null; commit(); } };
  const events = { pointerdown: down, pointermove: drag, pointerup: up, pointercancel: up };
  Object.entries(events).forEach(([k, f]) => el.addEventListener(k, f));
  el.classList.add('ed-moving');
  document.body.append(panel);
  panel.querySelector('button').focus({ preventScroll: true });
  moving = {
    nudge,
    end: () => {
      Object.entries(events).forEach(([k, f]) => el.removeEventListener(k, f));
      el.classList.remove('ed-moving');
      panel.remove();
      moving = null;
    },
  };
}

/** Tipografías de toda la web y disposición de la portada. */
function design() {
  const list = h('div', { class: 'two' });
  const picked = {};
  const draw = () => list.replaceChildren(...Object.entries(ROLES).map(([role, [label]]) => {
    const now = picked[role] ?? get(`style.roles.${role}`) ?? '';
    return field(label, fontSelect(now, `${fonts[role].name} (original)`, (id) => { picked[role] = id; draw(); }, label));
  }));
  draw();
  const mine = h('div', { style: 'display:flex;flex-wrap:wrap;gap:8px' });
  const drawMine = () => mine.replaceChildren(...Object.values(fonts).filter((f) => f.custom).map((f) => tool(`Borrar ${f.name}`, async () => {
    if (!(await ask(`¿Borrar «${f.name}»?`, 'Dejará de aparecer en la lista de tipografías.', 'Borrar tipografía', true))) return;
    if (await run(() => api('DELETE', `fonts/${f.id}`))) { delete fonts[f.id]; draw(); drawMine(); }
  }, { class: 'danger' })));
  drawMine();
  const flips = $('.home') && Object.entries({ about: 'Sobre mí: foto a la izquierda', services: 'Proyectos: textos y fotos a la izquierda, lista a la derecha', contact: 'Contacto: foto a la izquierda, formulario a la derecha' })
    .map(([key, label]) => [key, label, h('input', { type: 'checkbox', checked: Boolean(get(`style.flip.${key}`)) })]);
  dialog({
    title: 'Diseño de toda la web', action: 'Aplicar',
    body: [
      h('p', { class: 'hint' }, 'Cambia la tipografía de cada grupo de textos. Para cambiar un solo texto, haz doble clic en él.'), list,
      h('div', {}, h('button', { type: 'button', onclick: async () => { if (await newFont()) { draw(); drawMine(); } } }, 'Añadir tipografía')), mine,
      flips && h('h3', {}, 'Disposición de la portada'), flips && flips.map(([, label, input]) => h('label', { class: 'check' }, input, label)),
    ],
    submit: () => {
      change({
        ...Object.fromEntries(Object.entries(picked).map(([role, id]) => [`style.roles.${role}`, id || null])),
        ...Object.fromEntries((flips || []).filter(([key, , input]) => input.checked !== Boolean(get(`style.flip.${key}`))).map(([key, , input]) => [`style.flip.${key}`, input.checked])),
      });
    },
  });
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
const keepPlace = (now, image) => ({ ...(now?.x && { x: now.x }), ...(now?.y && { y: now.y }), id: image.id });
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
  if (image) ref.set(keepPlace(ref.get(), image));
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
  const swap = (images) => { if (images?.[0]) { value = keepPlace(value, images[0]); draw(); } };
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

/** Fotos por fila en la galería. */
function perRow(list, k) {
  const path = list.replace(/gallery$/, 'rows');
  const rows = [...get(path)];
  let r = 0;
  for (let i = rows[0] ?? 2; i <= k; i += rows[r] ?? 2) r += 1;
  while (rows.length <= r) rows.push(2);
  const select = h('select', { 'aria-label': 'Fotos en esta fila', onchange: () => change({ [path]: rows.with(r, Number(select.value)) }) },
    [1, 2, 4].map((n) => h('option', { value: n }, `${n} por fila`)));
  select.value = rows[r];
  return select;
}

function showTools(el) {
  if (!el || toolsFor === el || editing || moving || textFor) return;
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
    const box = el.closest(MOVABLE);
    buttons = [tool('Cambiar', () => replacePhoto(ref)), tool('Encuadrar', () => editPhoto(ref)),
      box && innerWidth >= 810 && tool('Mover', () => startMove({
        // La lista se vuelve a dibujar con cada cambio: se busca la foto otra vez al guardar.
        el: box, get: ref.get, set: ({ x, y }) => { const { x: _x, y: _y, ...rest } = ref.get(); ref.set({ ...rest, ...(x && { x }), ...(y && { y }) }); },
      }))];
    if (ref.list?.endsWith('.gallery')) buttons.push(perRow(ref.list, ref.k));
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
  const flip = project && h('input', { type: 'checkbox', checked: Boolean(item.flip) });
  const next = project && h('select', {}, h('option', { value: '' }, 'Ninguno'), content.projects.filter((p) => p !== item).map((p) => h('option', { value: p.id }, p.listTitle || p.title)));
  if (next) next.value = item.next || '';
  const date = post && h('input', { type: 'date', value: item.date });
  dialog({
    title: project ? 'Ajustes del proyecto' : 'Ajustes de la publicación', action: 'Aplicar', extra: [['Borrar…', 'remove', 'danger']],
    body: [
      h('label', { class: 'check' }, shown, 'Visible en la web'),
      project && h('label', { class: 'check' }, listed, 'Aparece en la página Proyectos'),
      project && h('label', { class: 'check' }, flip, 'Fotos a la izquierda y texto a la derecha'),
      cat && field('Categoría', cat), next && field('Siguiente proyecto', next, 'Enlace al final de la página.'), date && field('Fecha', date),
    ],
    submit: () => {
      change({
        [`${base}.hidden`]: !shown.checked,
        ...(project ? { [`${base}.listed`]: listed.checked, ...(flip.checked !== Boolean(item.flip) ? { [`${base}.flip`]: flip.checked } : {}), [`${base}.category`]: cat.value, [`${base}.next`]: next.value } : { [`${base}.date`]: date.value }),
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
  tool('Panel', () => go('/panel')), pages, (project || post) && tool('Ajustes', pageSettings), tool('Diseño', design), undoBtn, redoBtn,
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
  if (moving || inUi(ev.target) || ev.target.closest('.ed-add') || ev.target.isContentEditable) return;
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
  if (moving) return undefined;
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
  const step = moving && !ev.target.isContentEditable && { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[ev.key];
  if (step) { ev.preventDefault(); moving.nudge(...step); return; }
  if (moving && ev.key === 'Escape') { moving.end(); return; }
  const mod = ev.ctrlKey || ev.metaKey;
  const key = ev.key.toLowerCase();
  if (mod && key === 's') { ev.preventDefault(); save(); } else if (mod && key === 'z') { ev.preventDefault(); if (ev.shiftKey) redo(); else undo(); } else if (mod && key === 'y') { ev.preventDefault(); redo(); } else if (ev.key === 'Enter' && !inUi(ev.target) && !ev.target.closest('.ed-add') && !ev.target.isContentEditable) {
    ev.preventDefault();
    openEditor(ev.target);
  } else if (ev.key === 'Escape') { hideTools(); hideTextTools(); }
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
  if (image) ref.set(keepPlace(ref.get(), image));
});

// Preparar la página
document.body.append(tools, textTools, bar);
$$('a,img').forEach((el) => { el.draggable = false; });
$$('main a,header a,footer a').forEach((a) => a.setAttribute('tabindex', -1));
$$('[data-e]:not(input,textarea),.pic[data-list],[data-facts]').forEach((el) => {
  el.tabIndex = 0;
  if (el.matches('.pic,img')) { el.setAttribute('role', 'button'); if (el.matches('.pic')) el.setAttribute('aria-label', `Foto ${Number(el.dataset.index) + 1}`); }
});
drawBar();
