// Dibuja la página pedida con las mismas plantillas de la web y arranca el editor encima.
import { createRenderer } from '../render.js';
import { BASE, api, currentPage, link, session } from './common.js';

const page = currentPage();
try {
  const { content, media, fonts, settings, user } = await api('GET', 'content');
  const html = createRenderer({ content, media, fonts, settings, edit: true, user, base: BASE, version: 'editor' }).pageAt(page);
  const next = new DOMParser().parseFromString(html, 'text/html');
  document.replaceChild(document.adoptNode(next.documentElement), document.documentElement);
  await import('../editor.js');
} catch (err) {
  if (err.status === 401) {
    session.clear();
    location.replace(`${link('/panel')}?volver=${encodeURIComponent(page)}`);
  } else {
    document.querySelector('p').textContent = err.message;
  }
}
