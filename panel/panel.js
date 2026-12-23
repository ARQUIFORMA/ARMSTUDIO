import { api, ask, dialog, field, fileUrl, h, inEditor, link, mediaUrl, newPost, newProject, newSecret, open, secret, session, toast } from './common.js';

const app = document.getElementById('app');
const LOGO = fileUrl('n4DklPpV2nDBGs3q3zi6ny4nz8', 512, 'webp');
const when = (iso) => new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
const dayText = (d) => new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(d));
const cap = (s) => s[0].toUpperCase() + s.slice(1);
let user;

const button = (label, onclick, cls = '', props = {}) => h('button', { type: 'button', class: cls, onclick, ...props }, label);

/** Ejecuta una acción del servidor. Si la sesión ha caducado vuelve a la entrada. */
async function run(fn) {
  try {
    return await fn();
  } catch (err) {
    if (err.status === 401) { gate(false, err.message); return null; }
    toast(err.message, true);
    return null;
  }
}

// Entrada ---------------------------------------------------------------
function gate(setup, message = '') {
  const error = h('p', { class: 'err', role: 'alert' }, message);
  const go = h('button', { class: 'main' }, setup ? 'Crear administrador' : 'Entrar');
  const code = setup && h('input', { autocomplete: 'off', required: true });
  const name = setup && h('input', { autocomplete: 'name', maxlength: 80 });
  const username = h('input', { autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' });
  const password = h('input', { type: 'password', autocomplete: setup ? 'new-password' : 'current-password' });
  app.replaceChildren(h('main', { class: 'gate' }, h('form', {
    novalidate: true,
    onsubmit: async (ev) => {
      ev.preventDefault();
      if (go.disabled) return;
      go.disabled = true;
      error.textContent = '';
      try {
        const key = await (setup ? newSecret : secret)(username.value, password.value);
        const r = await api('POST', setup ? 'setup' : 'login', { username: username.value, secret: key, ...(setup ? { code: code.value, name: name.value } : {}) });
        session.set(r.token);
        user = r.user;
        const back = new URLSearchParams(location.search).get('volver');
        // Solo rutas de esta misma web.
        if (back && /^\/(?![/\\])/.test(back)) open(inEditor(back));
        else start();
      } catch (err) {
        error.textContent = err.message;
      } finally {
        go.disabled = false;
      }
    },
  }, h('img', { src: LOGO, alt: 'ARM Interior Design' }), h('h1', { style: 'font-size:28px;text-align:center' }, setup ? 'Crea el administrador' : 'Entrar en el panel'),
  setup && field('Código de instalación', code, 'Lo da la hoja de Google, en el menú ARM Studio.'), setup && field('Tu nombre', name),
  field('Usuario', username), field('Contraseña', password, setup ? 'Al menos 10 caracteres.' : null), error, go,
  !setup && button('Tengo un código de instalación', () => gate(true)))));
  (setup ? code : username).focus();
}

// Estructura --------------------------------------------------------------
const SECTIONS = {
  proyectos: ['Proyectos', projects],
  publicaciones: ['Publicaciones', posts],
  solicitudes: ['Solicitudes', requests, () => user.seesRequests],
  usuarios: ['Usuarios', users, () => user.role === 'admin'],
  ajustes: ['Ajustes', settings, () => user.role === 'admin'],
  copias: ['Copias', backups, () => user.role === 'admin'],
  cuenta: ['Mi cuenta', account],
};
let view;
let badge;
let leave = async () => true;

function start() {
  badge = h('b', { hidden: true });
  view = h('main', { class: 'view' });
  const links = Object.entries(SECTIONS).filter(([, s]) => !s[2] || s[2]()).map(([id, [label]]) => h('a', { href: `#${id}` }, label, id === 'solicitudes' && badge));
  app.replaceChildren(h('div', { class: 'shell' }, h('nav', { class: 'menu', 'aria-label': 'Panel' }, h('img', { src: LOGO, alt: 'ARM' }), links,
    h('p', { class: 'who' }, user.name),
    button('Salir', async () => { await run(() => api('POST', 'logout')); session.clear(); open('/panel'); })), view));
  show();
  if (user.seesRequests) run(async () => count((await api('GET', 'requests')).requests));
}
const count = (list) => {
  const n = list.filter((r) => r.status === 'nueva').length;
  badge.textContent = n;
  badge.hidden = !n;
  badge.setAttribute('aria-label', `${n} nuevas`);
};
let shown = '';
async function show() {
  const id = location.hash.slice(1);
  const section = SECTIONS[id] && (!SECTIONS[id][2] || SECTIONS[id][2]()) ? id : 'proyectos';
  if (section !== shown && !(await leave())) { history.replaceState(null, '', `#${shown}`); return; }
  leave = async () => true;
  shown = section;
  document.querySelectorAll('.menu a').forEach((a) => (a.hash === `#${section}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  document.title = `${SECTIONS[section][0]} | ARM Studio`;
  const fresh = await run(() => SECTIONS[section][1]());
  if (fresh && shown === section) view.replaceChildren(...fresh.flat().filter(Boolean));
}
addEventListener('hashchange', () => { if (user) show(); });

const head = (title, lead, ...actions) => [h('div', { class: 'head' }, h('h1', {}, title), h('div', { class: 'acts' }, actions)), lead && h('p', { class: 'lead' }, lead)];

// Proyectos y publicaciones --------------------------------------------------
const setHidden = (kind, item, hidden) => run(async () => {
  await api('POST', 'changes', { changes: [{ path: `${kind}.${item.id}.hidden`, value: hidden }, ...(kind === 'projects' && !hidden ? [{ path: `projects.${item.id}.listed`, value: true }] : [])] });
  toast(hidden ? 'Oculto. En un minuto dejará de verse en la web.' : 'Publicado. En un minuto se verá en la web.');
  show();
});
const removeItem = (kind, item, name) => run(async () => {
  if (!(await ask(`¿Borrar «${name}»?`, 'Dejará de estar en la web. Un administrador puede recuperarlo desde Copias. Si solo quieres retirarlo un tiempo, usa Ocultar.', `Borrar ${kind === 'projects' ? 'proyecto' : 'publicación'}`, true))) return;
  await api('DELETE', `${kind}/${item.id}`);
  toast('Borrado.');
  show();
});

async function projects() {
  const { content, media } = await api('GET', 'content');
  const create = async () => { const r = await newProject(content, media); if (r) open(inEditor(r.path)); };
  const move = (id, dir) => run(async () => { await api('POST', `projects/${id}/move`, { dir }); show(); });
  return [
    ...head('Proyectos', 'Abre un proyecto para cambiar sus textos y fotos con doble clic, sobre la propia web.',
      h('a', { class: 'btn', href: link('/?editar') }, 'Editar la portada'), button('Nuevo proyecto', create, 'main')),
    ...content.categories.flatMap((c) => {
      const items = content.projects.filter((p) => p.category === c.id);
      return [h('h2', {}, c.listTitle), items.length ? h('ul', { class: 'items' }, items.map((p, i) => {
        const name = (p.listTitle || p.title).replace(/\s+/g, ' ');
        const off = p.hidden || !p.listed;
        return h('li', { class: off ? 'off' : '' }, h('img', { src: mediaUrl(media, p.cover.id, 512), alt: '', loading: 'lazy' }),
          h('div', {}, h('p', { class: 'name' }, name), h('p', { class: 'hint' }, p.hidden ? 'Oculto' : p.listed ? p.place || 'Visible' : 'Solo con enlace directo')),
          h('div', { class: 'acts' }, h('a', { class: 'btn main', href: link(inEditor(p.path)) }, 'Editar'),
            i > 0 && button('↑', () => move(p.id, -1), '', { 'aria-label': `Subir ${name}`, title: 'Subir' }),
            i < items.length - 1 && button('↓', () => move(p.id, 1), '', { 'aria-label': `Bajar ${name}`, title: 'Bajar' }),
            button(off ? 'Mostrar' : 'Ocultar', () => setHidden('projects', p, !off)),
            button('Borrar', () => removeItem('projects', p, name), 'danger')));
      })) : h('p', { class: 'hint' }, 'Sin proyectos. Esta categoría no aparece en la página Proyectos.')];
    }),
  ];
}

async function posts() {
  const { content, media, showPosts } = await api('GET', 'content');
  const create = async () => { const r = await newPost(media); if (r) open(inEditor(r.path)); };
  const items = [...content.posts].sort((a, b) => b.date.localeCompare(a.date));
  return [
    ...head('Publicaciones', showPosts ? 'Noticias y novedades del estudio.' : 'La sección está apagada: puedes preparar publicaciones, pero la web no las muestra. Un administrador la activa en Ajustes.', button('Nueva publicación', create, 'main')),
    items.length ? h('ul', { class: 'items', style: 'margin-top:20px' }, items.map((p) => h('li', { class: p.hidden ? 'off' : '' }, h('img', { src: mediaUrl(media, p.cover.id, 512), alt: '', loading: 'lazy' }),
      h('div', {}, h('p', { class: 'name' }, p.title), h('p', { class: 'hint' }, `${dayText(p.date)}${p.hidden ? ', oculta' : ''}`)),
      h('div', { class: 'acts' }, h('a', { class: 'btn main', href: link(inEditor(`/publicaciones/${p.slug}`)) }, 'Editar'),
        button(p.hidden ? 'Mostrar' : 'Ocultar', () => setHidden('posts', p, !p.hidden)), button('Borrar', () => removeItem('posts', p, p.title), 'danger')))))
      : h('p', { class: 'empty' }, 'Todavía no hay publicaciones. Crea la primera con un título, un texto y sus fotos.'),
  ];
}

// Solicitudes -------------------------------------------------------------
let filter = 'todas';
async function requests() {
  const { requests: list, statuses } = await api('GET', 'requests');
  count(list);
  const today = new Date().toLocaleDateString('sv-SE');
  const due = (r) => r.followUp && r.followUp <= today && r.status !== 'cerrada';
  const box = h('div');
  const chips = h('div', { class: 'filters' });
  const draw = () => {
    chips.replaceChildren(...['todas', ...statuses].map((s) => button(`${cap(s)} (${s === 'todas' ? list.length : list.filter((r) => r.status === s).length})`, () => { filter = s; draw(); }, '', { 'aria-pressed': filter === s ? 'true' : 'false' })));
    const items = list.filter((r) => filter === 'todas' || r.status === filter);
    box.replaceChildren(...(items.length ? items.map(card) : [h('p', { class: 'empty' }, list.length ? 'No hay solicitudes en este estado.' : 'Todavía no ha escrito nadie. Aquí aparecerán los mensajes del formulario de contacto.')]));
  };
  const card = (r) => {
    const status = h('select', {}, statuses.map((s) => h('option', { value: s }, cap(s))));
    status.value = r.status;
    const notes = h('textarea', { value: r.notes, maxlength: 5000 });
    const next = h('input', { type: 'date', value: r.followUp });
    const saveIt = async (patch) => run(async () => {
      Object.assign(r, (await api('PATCH', `requests/${r.id}`, patch)).request);
      count(list);
      toast('Guardado.');
    });
    status.addEventListener('change', async () => { await saveIt({ status: status.value }); draw(); });
    notes.addEventListener('change', () => saveIt({ notes: notes.value }));
    next.addEventListener('change', () => saveIt({ followUp: next.value }));
    return h('details', { class: 'req' }, h('summary', {}, h('div', {}, h('p', { class: 'name', style: 'font-weight:500' }, r.name), h('p', { class: 'hint' }, when(r.date))),
      due(r) ? h('span', { class: 'pill due' }, 'Toca seguimiento') : h('span'), h('span', { class: `pill${r.status === 'nueva' ? ' new' : ''}` }, cap(r.status))),
    h('div', { class: 'in' }, h('p', { class: 'msg' }, r.message),
      h('p', {}, h('a', { href: `mailto:${encodeURIComponent(r.email)}` }, r.email)),
      r.notifyError && h('p', { class: 'err' }, 'El aviso por email no llegó a enviarse. La solicitud está guardada aquí.'),
      h('div', { class: 'two' }, field('Estado', status), field('Próximo seguimiento', next)), field('Notas', notes, 'Se guardan al salir del cuadro.'),
      h('div', {}, button('Borrar solicitud', async () => {
        if (!(await ask('¿Borrar esta solicitud?', `Se borrará el mensaje de ${r.name}. No se puede deshacer.`, 'Borrar solicitud', true))) return;
        if (await run(() => api('DELETE', `requests/${r.id}`))) { list.splice(list.indexOf(r), 1); count(list); draw(); toast('Borrada.'); }
      }, 'danger'))));
  };
  draw();
  return [...head('Solicitudes', 'Mensajes que llegan desde el formulario de la web.'), chips, box];
}

// Usuarios ------------------------------------------------------------------
const ROLES = { editor: 'Editor: cambia textos, fotos, proyectos y publicaciones', admin: 'Administrador: además gestiona usuarios, ajustes y copias' };
function userForm(u) {
  const name = h('input', { value: u?.name ?? '', maxlength: 80 });
  const username = h('input', { autocomplete: 'off', autocapitalize: 'none', maxlength: 60 });
  const password = h('input', { type: 'password', autocomplete: 'new-password' });
  const see = h('input', { type: 'checkbox', onchange: () => { password.type = see.checked ? 'text' : 'password'; } });
  const role = h('select', {}, Object.entries(ROLES).map(([v, l]) => h('option', { value: v }, l)));
  role.value = u?.role ?? 'editor';
  const inbox = h('input', { type: 'checkbox', checked: u?.role === 'editor' && u.seesRequests });
  return dialog({
    title: u ? `Cambiar a ${u.name}` : 'Nuevo usuario', action: u ? 'Guardar usuario' : 'Crear usuario', dismissable: false,
    body: [field('Nombre', name), !u && field('Usuario', username, 'Sin espacios, por ejemplo laura.'),
      field(u ? 'Contraseña nueva' : 'Contraseña', password, u ? 'Déjala vacía para no cambiarla.' : 'Al menos 10 caracteres. Dásela en persona o por teléfono.'),
      h('label', { class: 'check' }, see, 'Mostrar la contraseña'), field('Permisos', role),
      h('label', { class: 'check' }, inbox, 'Puede ver las solicitudes del formulario (los administradores siempre pueden)')],
    submit: async () => {
      const body = { name: name.value, role: role.value, seesRequests: inbox.checked };
      if (u) return api('PATCH', `users/${u.id}`, { ...body, ...(password.value ? { secret: await newSecret(u.username, password.value) } : {}) });
      return api('POST', 'users', { ...body, username: username.value, secret: await newSecret(username.value, password.value) });
    },
  });
}
async function users() {
  const { users: list } = await api('GET', 'users');
  const open = async (u) => { if (await userForm(u)) { toast(u ? 'Usuario guardado.' : 'Usuario creado.'); show(); } };
  return [...head('Usuarios', 'Crea un usuario para cada persona. Así cada una entra con su clave y se sabe quién cambió qué.', button('Nuevo usuario', () => open(), 'main')),
    h('ul', { class: 'items plain', style: 'margin-top:20px' }, list.map((u) => h('li', {}, h('div', {}, h('p', { class: 'name' }, u.name), h('p', { class: 'hint' }, `${u.username}, ${u.role === 'admin' ? 'administrador' : u.seesRequests ? 'editor con solicitudes' : 'editor'}`)),
      h('div', { class: 'acts' }, button('Cambiar', () => open(u)), u.id !== user.id && button('Borrar', async () => {
        if (!(await ask(`¿Borrar a ${u.name}?`, 'No podrá volver a entrar. Lo que haya publicado se queda en la web.', 'Borrar usuario', true))) return;
        if (await run(() => api('DELETE', `users/${u.id}`))) { toast('Usuario borrado.'); show(); }
      }, 'danger')))))];
}

// Ajustes ---------------------------------------------------------------------
async function settings() {
  const { settings: s } = await api('GET', 'settings');
  const wa = h('input', { type: 'checkbox', checked: s.showWhatsapp });
  const postsOn = h('input', { type: 'checkbox', checked: s.showPosts });
  const phone = h('input', { type: 'tel', value: s.whatsapp, inputmode: 'tel' });
  const mail = h('input', { type: 'email', value: s.notifyEmail });
  const site = h('input', { type: 'url', value: s.siteUrl });
  const error = h('p', { class: 'err', role: 'alert' });
  let touched = false;
  leave = async () => !touched || ask('Tienes ajustes sin guardar', 'Si sales ahora se perderán.', 'Salir sin guardar', true);
  return [...head('Ajustes'), h('form', {
    class: 'form', novalidate: true, oninput: () => { touched = true; },
    onsubmit: async (ev) => {
      ev.preventDefault();
      error.textContent = '';
      try {
        await api('PATCH', 'settings', { showWhatsapp: wa.checked, showPosts: postsOn.checked, whatsapp: phone.value, notifyEmail: mail.value, siteUrl: site.value });
        touched = false;
        toast('Ajustes guardados. En un minuto se verán en la web.');
      } catch (err) { error.textContent = err.message; }
    },
  }, h('label', { class: 'check' }, postsOn, 'Mostrar la sección Publicaciones en la web y en el menú'),
  h('label', { class: 'check' }, wa, 'Mostrar un botón flotante de WhatsApp'),
  field('Teléfono de WhatsApp', phone, 'Con prefijo y sin el signo +. También se usa en los enlaces del pie.'),
  field('Email para avisos de solicitudes', mail, 'Recibirás un correo con cada mensaje del formulario. Vacío para no recibirlos.'),
  field('Dirección de la web', site, 'Cámbiala solo cuando GitHub Pages ya funcione con tu dominio.'),
  error, h('button', { class: 'main' }, 'Guardar ajustes'))];
}

// Copias ------------------------------------------------------------------------
const saveCopy = () => run(async () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(await api('GET', 'backup'), null, 1)], { type: 'application/json' }));
  h('a', { href: url, download: `copia-arm-studio-${new Date().toISOString().slice(0, 10)}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
});
async function backups() {
  const { versions, zip } = await api('GET', 'versions');
  return [...head('Copias', 'Cada vez que alguien guarda se conserva cómo estaba la web antes. Se guardan las últimas 60 versiones.', h('a', { class: 'btn', href: zip }, 'Descargar la web y las fotos'), button('Descargar textos y solicitudes', saveCopy, 'main')),
    versions.length ? h('ul', { class: 'items plain', style: 'margin-top:20px' }, versions.map((v) => h('li', {}, h('div', {}, h('p', { class: 'name' }, `Antes de: ${v.summary}`), h('p', { class: 'hint' }, `${when(v.date)}, ${v.who}`)),
      h('div', { class: 'acts' }, button('Recuperar', async () => {
        if (!(await ask('¿Volver a esta versión?', `Los textos, las fotos y los proyectos quedarán como estaban el ${when(v.date)}. La versión actual también se guarda, así que podrás volver a ella.`, 'Recuperar versión'))) return;
        if (await run(() => api('POST', `versions/${v.id}/restore`))) { toast('Versión recuperada.'); show(); }
      })))))
      : h('p', { class: 'empty' }, 'Todavía no hay versiones. Aparecerán cuando guardes el primer cambio.')];
}

// Mi cuenta ------------------------------------------------------------------------
async function account() {
  const current = h('input', { type: 'password', autocomplete: 'current-password' });
  const next = h('input', { type: 'password', autocomplete: 'new-password' });
  const error = h('p', { class: 'err', role: 'alert' });
  return [...head('Mi cuenta', `Entras como ${user.username}.`), h('form', {
    class: 'form', novalidate: true,
    onsubmit: async (ev) => {
      ev.preventDefault();
      error.textContent = '';
      try {
        await api('POST', 'password', { current: await secret(user.username, current.value), secret: await newSecret(user.username, next.value) });
        ev.target.reset();
        toast('Contraseña cambiada.');
      } catch (err) { error.textContent = err.message; }
    },
  }, field('Contraseña actual', current), field('Contraseña nueva', next, 'Al menos 10 caracteres. Se cerrará la sesión en tus otros dispositivos.'), error, h('button', { class: 'main' }, 'Cambiar contraseña'))];
}

const me = await run(() => api('GET', 'me'));
if (me) {
  user = me.user;
  if (user) start();
  else gate(me.needsSetup);
} else if (!app.querySelector('form')) app.append(h('main', { class: 'gate' }, h('p', {}, 'El panel no responde. Recarga la página en un momento.')));
