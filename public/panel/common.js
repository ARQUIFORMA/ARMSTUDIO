// Funciones compartidas por el editor visual y el panel.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value' || k === 'checked') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function api(method, path, body) {
  const raw = body instanceof Blob;
  let res;
  try {
    res = await fetch(`/api/${path}`, {
      method,
      headers: { 'X-Arm': '1', ...(body && !raw ? { 'Content-Type': 'application/json' } : {}) },
      body: raw ? body : body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError('No hay conexión. Comprueba internet y vuelve a intentarlo.', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || 'Algo ha fallado. Inténtalo de nuevo.', res.status);
  return data;
}

export function toast(text, bad = false) {
  let box = document.querySelector('.toasts');
  if (!box) box = document.body.appendChild(h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite', popover: 'manual' }));
  const item = h('div', { class: bad ? 'bad' : '' }, text);
  box.append(item);
  // Se vuelve a abrir para quedar por encima de cualquier diálogo.
  box.hidePopover();
  box.showPopover();
  setTimeout(() => item.remove(), bad ? 7000 : 3200);
}

/** Abre un diálogo con formulario. `submit` puede lanzar un error: se muestra y el diálogo sigue abierto. */
export function dialog({ title, body, action, danger = false, wide = false, submit, extra = [], dismissable = true }) {
  return new Promise((resolve) => {
    const error = h('p', { class: 'err', role: 'alert' });
    const go = action && h('button', { type: 'submit', class: `main${danger ? ' danger' : ''}` }, action);
    let touched = false;
    const cancel = async () => {
      if (!dismissable && touched && !(await ask('¿Cerrar sin guardar?', 'Perderás lo que has escrito en esta ventana.', 'Cerrar sin guardar', true))) return;
      close(null);
    };
    const el = h('dialog', { class: `ui${wide ? ' wide' : ''}`, 'aria-label': title },
      h('form', {
        novalidate: true,
        oninput: () => { touched = true; },
        onsubmit: async (ev) => {
          ev.preventDefault();
          if (!go || go.disabled) return;
          go.disabled = true;
          error.textContent = '';
          try {
            const value = submit ? await submit() : true;
            close(value ?? true);
          } catch (err) {
            error.textContent = err.message;
          } finally {
            go.disabled = false;
          }
        },
      }, h('h2', {}, title), body, error,
      h('div', { class: 'acts' }, extra.map(([label, value, cls]) => h('button', { type: 'button', class: cls, onclick: () => close(value) }, label)),
        h('button', { type: 'button', onclick: cancel }, action ? 'Cancelar' : 'Cerrar'), go)));
    const close = (value) => {
      if (!el.isConnected) return;
      el.close();
      el.remove();
      resolve(value);
    };
    el.addEventListener('cancel', (ev) => { ev.preventDefault(); cancel(); });
    document.body.append(el);
    el.showModal();
    (el.querySelector('input:not([type=file]),textarea,select') ?? (danger ? null : go) ?? el.querySelector('.acts button')).focus();
  });
}

export const ask = (title, text, action, danger = false) =>
  dialog({ title, body: h('p', {}, text), action, danger }).then(Boolean);

export const field = (label, input, hint) => h('label', { class: 'f' }, label, input, hint && h('small', {}, hint));

// Fotos ---------------------------------------------------------------
const toBlob = (canvas, type, q) => new Promise((resolve) => canvas.toBlob(resolve, type, q));

/** Reduce la foto en el navegador a varios tamaños y la sube. Devuelve {id, media}. */
export async function uploadPhoto(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(/hei[cf]/i.test(`${file.type} ${file.name}`)
      ? `«${file.name}» está en formato HEIC y este navegador no lo abre. Guárdala como JPG y vuelve a subirla.`
      : `«${file.name}» no se puede abrir como foto. Usa JPG, PNG o WebP.`);
  }
  const { width: w, height: h0 } = bitmap;
  const max = Math.min(w, 2048);
  const sizes = [...[512, 1024].filter((s) => s < max), max];
  const canvases = sizes.map((s) => {
    const c = document.createElement('canvas');
    c.width = s;
    c.height = Math.max(1, Math.round((h0 * s) / w));
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, c.width, c.height);
    return c;
  });
  bitmap.close();
  let type = 'image/webp';
  let blobs = await Promise.all(canvases.map((c) => toBlob(c, type, 0.86)));
  if (blobs.some((b) => b?.type !== type)) {
    // Safari no crea WebP: PNG si hay transparencia y JPG en el resto.
    const [s] = canvases;
    const px = s.getContext('2d').getImageData(0, 0, s.width, s.height).data;
    let clear = false;
    for (let i = 3; i < px.length && !clear; i += 4) clear = px[i] < 250;
    type = clear ? 'image/png' : 'image/jpeg';
    blobs = await Promise.all(canvases.map((c) => toBlob(c, type, 0.86)));
  }
  const q = new URLSearchParams({ w, h: h0, sizes: sizes.join(), lengths: blobs.map((b) => b.size).join() });
  return api('POST', `media?${q}`, new Blob(blobs, { type: 'application/octet-stream' }));
}

export function pickFiles(multiple = true) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept: 'image/*', multiple, hidden: true });
    input.addEventListener('change', () => { resolve([...input.files]); input.remove(); });
    input.addEventListener('cancel', () => { resolve([]); input.remove(); });
    document.body.append(input);
    input.click();
  });
}

/** Sube varias fotos en orden. Las que fallan se avisan y no detienen al resto. */
export async function uploadAll(files, media, onProgress = () => {}) {
  const done = [];
  let n = 0;
  for (const file of files) {
    n += 1;
    onProgress(files.length > 1 ? `Subiendo foto ${n} de ${files.length}…` : 'Subiendo la foto…');
    try {
      const r = await uploadPhoto(file);
      media[r.id] = r.media;
      done.push({ id: r.id });
    } catch (err) {
      if (err.status === 401) throw err;
      toast(err.message, true);
    }
  }
  onProgress('');
  return done;
}

export const fileUrl = (id, size, ext) => `/media/${id}-${size}.${ext}`;
export const mediaUrl = (media, id, width) => {
  const m = media[id];
  return m ? fileUrl(id, m.sizes.find((s) => s >= width) ?? m.sizes.at(-1), m.ext) : '';
};

/** Biblioteca: elegir entre las fotos ya subidas. */
export function library(media, multiple = false) {
  const chosen = new Set();
  const ids = Object.keys(media).sort((a, b) => (media[b].date ?? '').localeCompare(media[a].date ?? ''));
  const grid = h('div', { class: 'thumbs' }, ids.map((id, i) => h('button', {
    type: 'button', class: 'thumb', 'aria-pressed': 'false', 'aria-label': `Foto ${i + 1}`,
    onclick: (ev) => {
      if (!multiple) {
        grid.querySelectorAll('.sel').forEach((x) => { if (x !== ev.currentTarget) { x.classList.remove('sel'); x.setAttribute('aria-pressed', 'false'); } });
        for (const x of [...chosen]) if (x !== id) chosen.delete(x);
      }
      const on = !chosen.has(id);
      if (on) chosen.add(id); else chosen.delete(id);
      ev.currentTarget.classList.toggle('sel', on);
      ev.currentTarget.setAttribute('aria-pressed', on);
    },
  }, h('img', { src: mediaUrl(media, id, 512), alt: '', loading: 'lazy' }))));
  return dialog({
    title: multiple ? 'Elige las fotos' : 'Elige una foto', wide: true, action: multiple ? 'Añadir las elegidas' : 'Usar esta foto', body: grid,
    submit: () => {
      if (!chosen.size) throw new Error('Toca una foto para elegirla.');
      return [...chosen].map((id) => ({ id }));
    },
  });
}

/** Selector de varias fotos con orden, para los diálogos de crear. */
export function photoPicker(media, firstLabel = 'Portada') {
  let images = [];
  let busy = false;
  const grid = h('div', { class: 'thumbs' });
  const status = h('p', { class: 'hint', role: 'status' });
  const draw = () => {
    grid.replaceChildren(...images.map((im, i) => h('div', { class: 'thumb' },
      h('img', { src: mediaUrl(media, im.id, 512), alt: `Foto ${i + 1}` }), i === 0 && h('span', { class: 'tag' }, firstLabel),
      h('div', { class: 'mini' },
        i > 0 && h('button', { type: 'button', 'aria-label': `Mover antes la foto ${i + 1}`, title: 'Mover antes', onclick: () => { [images[i - 1], images[i]] = [images[i], images[i - 1]]; draw(); } }, '←'),
        h('button', { type: 'button', class: 'danger', 'aria-label': `Quitar la foto ${i + 1}`, title: 'Quitar', onclick: () => { images.splice(i, 1); draw(); } }, '×')))));
  };
  const add = async (files) => {
    const photos = files.filter((f) => f.type.startsWith('image/') || /\.hei[cf]$/i.test(f.name));
    if (!photos.length) return;
    busy = true;
    try {
      images = images.concat(await uploadAll(photos, media, (t) => { status.textContent = t; }));
    } catch (err) {
      status.textContent = err.message;
    } finally {
      busy = false;
      draw();
    }
  };
  const drop = h('div', { class: 'drop' },
    h('p', {}, 'Arrastra aquí las fotos o elígelas. Puedes subir muchas a la vez.'),
    h('div', { style: 'display:flex;flex-wrap:wrap;gap:8px;justify-content:center' },
      h('button', { type: 'button', onclick: async () => add(await pickFiles()) }, 'Subir fotos'),
      h('button', { type: 'button', onclick: async () => { const r = await library(media, true); if (r) { images = images.concat(r); draw(); } } }, 'Ya subidas')), status);
  drop.addEventListener('dragover', (ev) => { ev.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (ev) => { ev.preventDefault(); drop.classList.remove('over'); add([...ev.dataTransfer.files]); });
  return {
    el: h('div', { style: 'display:grid;gap:12px' }, drop, grid),
    value: () => {
      if (busy) throw new Error('Espera a que terminen de subir las fotos.');
      if (!images.length) throw new Error('Añade al menos una foto.');
      return images;
    },
  };
}

// Tipografías -----------------------------------------------------------
const WEIGHTS = [[/variable|wght/, '100 900'], [/thin|hairline/, '100'], [/(extra|ultra)[ _-]?light/, '200'], [/light/, '300'], [/medium/, '500'], [/(semi|demi)[ _-]?bold/, '600'], [/(extra|ultra)[ _-]?bold/, '800'], [/black|heavy/, '900'], [/bold/, '700']];
const weightOf = (file) => WEIGHTS.find(([re]) => re.test(file.toLowerCase()))?.[1] ?? '400';
const nameOf = (file) => file.replace(/\.[^.]+$/, '').replace(/[-_ ]?(variable.*|\[.*|(extra|ultra|semi|demi)?[ _-]?(thin|light|regular|medium|bold|black|heavy)?[ _-]?(italic|oblique)?)$/i, '').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').trim();

/** Añade una tipografía por nombre (Google Fonts) o con sus archivos. Devuelve la tipografía o null. */
export function addFont() {
  let files = [];
  const google = h('input', { autocomplete: 'off', placeholder: 'Ej.: Marcellus' });
  const name = h('input', { maxlength: 60, autocomplete: 'off' });
  const list = h('p', { class: 'hint' }, 'Formatos WOFF2, WOFF, TTF u OTF. Puedes elegir varios grosores a la vez.');
  const nameField = field('Nombre de la tipografía', name);
  nameField.hidden = true;
  const pick = h('input', { type: 'file', multiple: true, hidden: true, accept: '.woff2,.woff,.ttf,.otf', onchange: () => {
    files = [...pick.files];
    list.textContent = files.map((f) => f.name).join(', ');
    nameField.hidden = !files.length;
    if (files.length) name.value ||= nameOf(files[0].name);
  } });
  return dialog({
    title: 'Añadir tipografía', action: 'Añadir', dismissable: false,
    body: [
      field('Por su nombre en Google Fonts', google, 'Se busca y se guarda en tu web.'),
      h('p', {}, 'O sube los archivos, si la has comprado o la tienes en el ordenador:'),
      h('div', {}, h('button', { type: 'button', onclick: () => pick.click() }, 'Elegir archivos'), pick), list, nameField,
      h('p', { class: 'hint' }, 'Usa solo tipografías con licencia para web.'),
    ],
    submit: async () => {
      if (!files.length) {
        if (!google.value.trim()) throw new Error('Escribe un nombre o elige los archivos.');
        return (await api('POST', 'fonts/google', { name: google.value })).font;
      }
      if (!name.value.trim()) throw new Error('Ponle un nombre a la tipografía.');
      let font;
      for (const f of files) {
        const q = new URLSearchParams({ name: name.value.trim(), weight: weightOf(f.name), style: /italic|oblique/i.test(f.name) ? 'italic' : 'normal' });
        ({ font } = await api('POST', `fonts?${q}`, f));
      }
      return font;
    },
  });
}

export function newProject(content, media, category) {
  const title = h('input', { maxlength: 300, autocomplete: 'off' });
  const cat = h('select', {}, content.categories.map((c) => h('option', { value: c.id }, c.listTitle)));
  if (category) cat.value = category;
  const place = h('input', { maxlength: 300, placeholder: 'Ej.: Albir', autocomplete: 'off' });
  const text = h('textarea', { maxlength: 12000 });
  const state = h('input', { placeholder: 'Ej.: Construido' });
  const date = h('input', { placeholder: 'Ej.: Marzo 2025' });
  const photos = photoPicker(media);
  const hidden = h('input', { type: 'checkbox' });
  return dialog({
    title: 'Nuevo proyecto', action: 'Crear proyecto', dismissable: false,
    body: [
      field('Nombre del proyecto', title),
      h('div', { class: 'two' }, field('Categoría', cat), field('Lugar', place)),
      field('Descripción', text),
      h('div', { class: 'two' }, field('Estado', state), field('Fecha', date)),
      photos.el,
      h('p', { class: 'hint' }, 'La primera foto será la portada, las cinco siguientes irán junto al texto y el resto en la galería. Después podrás cambiarlo todo con doble clic.'),
      h('label', { class: 'check' }, hidden, 'Guardar oculto: solo se verá en el editor hasta que lo publiques'),
    ],
    submit: async () => {
      if (!title.value.trim()) throw new Error('Escribe el nombre del proyecto.');
      const images = photos.value();
      return api('POST', 'projects', {
        title: title.value, category: cat.value, place: place.value, text: text.value, images, hidden: hidden.checked,
        facts: [['Estado:', state], ['Fecha:', date], ['Situación:', place]].map(([label, i]) => ({ label, value: i.value })),
      });
    },
  });
}

export function newPost(media) {
  const title = h('input', { maxlength: 300, autocomplete: 'off' });
  const text = h('textarea', { maxlength: 12000, style: 'min-height:180px' });
  const photos = photoPicker(media);
  const hidden = h('input', { type: 'checkbox' });
  return dialog({
    title: 'Nueva publicación', action: 'Crear publicación', dismissable: false,
    body: [field('Título', title), field('Texto', text), photos.el, h('label', { class: 'check' }, hidden, 'Guardar oculta: solo se verá en el editor hasta que la publiques')],
    submit: async () => {
      if (!title.value.trim()) throw new Error('Escribe el título de la publicación.');
      const images = photos.value();
      return api('POST', 'posts', { title: title.value, text: text.value, images, hidden: hidden.checked });
    },
  });
}

export const inEditor = (path) => `${encodeURI(path)}?editar`;
