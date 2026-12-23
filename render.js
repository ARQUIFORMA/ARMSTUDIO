// Plantillas públicas. Con `edit` activo añaden los atributos que usa el editor visual.
import { faceCss, itemStyle, rolesCss } from './look.js';

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const ICONS = {
  arrow: 'M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z',
  instagram: 'M7.8 2h8.4C19.4 2 22 4.6 22 7.8v8.4a5.8 5.8 0 0 1-5.8 5.8H7.8C4.6 22 2 19.4 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2m-.2 2A3.6 3.6 0 0 0 4 7.6v8.8C4 18.39 5.61 20 7.6 20h8.8a3.6 3.6 0 0 0 3.6-3.6V7.6C20 5.61 18.39 4 16.4 4H7.6m9.65 1.5a1.25 1.25 0 0 1 1.25 1.25A1.25 1.25 0 0 1 17.25 8 1.25 1.25 0 0 1 16 6.75a1.25 1.25 0 0 1 1.25-1.25M12 7a5 5 0 0 1 5 5 5 5 0 0 1-5 5 5 5 0 0 1-5-5 5 5 0 0 1 5-5m0 2a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3z',
  mail: 'M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z',
  whatsapp: 'M16.75 13.96c.25.13.41.2.46.3.06.11.04.61-.21 1.18-.2.56-1.24 1.1-1.7 1.12-.46.02-.47.36-2.96-.73-2.49-1.09-3.99-3.75-4.11-3.92-.12-.17-.96-1.38-.92-2.61.05-1.22.69-1.8.95-2.04.24-.26.51-.29.68-.26h.47c.15 0 .36-.06.55.45l.69 1.87c.06.13.1.28.01.44l-.27.41-.39.42c-.12.12-.26.25-.12.5.12.26.62 1.09 1.32 1.78.91.88 1.71 1.17 1.95 1.3.24.14.39.12.54-.04l.81-.94c.19-.25.35-.19.58-.11l1.67.88M12 2a10 10 0 0 1 10 10 10 10 0 0 1-10 10c-1.97 0-3.8-.57-5.35-1.55L2 22l1.55-4.65A9.969 9.969 0 0 1 2 12 10 10 0 0 1 12 2m0 2a8 8 0 0 0-8 8c0 1.72.54 3.31 1.46 4.61L4.5 19.5l2.89-.96A7.95 7.95 0 0 0 12 20a8 8 0 0 0 8-8 8 8 0 0 0-8-8z',
};
const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${ICONS[name]}"/></svg>`;

export const fileUrl = (id, size, ext) => `/media/${id}-${size}.${ext}`;
export const projectPath = (p) => p.path;
export const postPath = (p) => `/publicaciones/${p.slug}`;
const mediaUrl = (media, id, width) => {
  const m = media[id];
  if (!m) return '';
  const size = m.sizes.find((s) => s >= width) ?? m.sizes.at(-1);
  return fileUrl(id, size, m.ext);
};

export function createRenderer({ content, media, fonts, settings, edit, user, origin = '', base = '', api = '', version }) {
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
