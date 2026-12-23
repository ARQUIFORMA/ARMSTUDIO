(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const phone = matchMedia('(max-width: 809.98px)');

  // Aparece una vez cuando el elemento observado entra en pantalla.
  const once = (watch, target, options) => {
    if (!watch || !target) return;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((x) => x.isIntersecting)) return;
      target.classList.add('is-in');
      io.disconnect();
    }, options);
    io.observe(watch);
  };
  once($('.about'), $('.about-in'));
  // La columna es más alta que la pantalla: entra al pasar la mitad de la ventana.
  once($('.right'), $('.right-in'), { rootMargin: '0px 0px -50% 0px' });
  $$('.rise').forEach((el) => once(el.parentElement, el, { threshold: 0.9 }));
  once($('.contact-img'), $('.contact-img'), { threshold: 0.5 });
  once($('.quote'), $('.quote'), { threshold: 0.5 });

  // La cabecera se oculta al bajar y vuelve al subir.
  const nav = $('[data-nav]');
  const about = $('.about');
  const heroContent = $('.hero-content');
  let last = scrollY;
  let queued = false;
  const update = () => {
    queued = false;
    const y = scrollY;
    if (Math.abs(y - last) > 1) {
      nav.classList.toggle('is-off', y > last && y > 0 && !nav.classList.contains('is-open'));
      last = y;
    }
    if (about && !reduced.matches) {
      const end = heroContent.getBoundingClientRect().bottom + y - innerHeight / 2;
      const p = Math.min(1, Math.max(0, y / end));
      about.style.opacity = p < 1 ? 0.5 + p / 2 : '';
      about.style.transform = p < 1 ? `translateX(${19 * (1 - p)}px) scale(${0.5 + p / 2})` : '';
    }
  };
  const queue = () => {
    if (!queued) requestAnimationFrame(update);
    queued = true;
  };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue, { passive: true });
  update();

  // Categoría activa en la columna fija.
  const spies = $$('[data-spy]');
  if (spies.length) {
    const seen = new Map();
    const sections = [...spies.map((a) => document.getElementById(a.dataset.spy)), $('#subheadline')];
    const io = new IntersectionObserver((entries) => {
      entries.forEach((x) => seen.set(x.target, x.boundingClientRect.top < innerHeight / 2));
      let active = -1;
      sections.forEach((s, i) => { if (seen.get(s)) active = i; });
      spies.forEach((a, i) => a.classList.toggle('is-on', i === active));
    }, { rootMargin: '0px 0px -50% 0px' });
    sections.forEach((s) => io.observe(s));
  }

  // Menú del móvil
  const burger = $('.burger');
  const menu = $('#menu');
  const setMenu = (open) => {
    nav.classList.toggle('is-open', open);
    document.documentElement.classList.toggle('menu-open', open);
    burger.setAttribute('aria-expanded', open);
    burger.setAttribute('aria-label', open ? 'Cerrar el menú' : 'Abrir el menú');
    $$('main, footer').forEach((el) => { el.inert = open; });
  };
  burger.addEventListener('click', () => setMenu(!nav.classList.contains('is-open')));
  menu.addEventListener('click', (ev) => {
    const a = ev.target.closest('a');
    if (!a) return;
    if (phone.matches && a.dataset.phoneHref) a.href = a.dataset.phoneHref;
    setMenu(false);
  });
  addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape' || !nav.classList.contains('is-open')) return;
    setMenu(false);
    burger.focus();
  });
  phone.addEventListener('change', () => setMenu(false));

  // Formulario
  const form = $('.contact form');
  if (form) {
    const started = Date.now();
    const msg = $('.form-msg', form);
    const button = $('button', form);
    const label = $('.lbl', form);
    const fields = $$('input[required],textarea', form);
    const problem = (f) => {
      if (!f.value.trim()) return { nombre: 'Escribe tu nombre.', email: 'Escribe tu email.', mensaje: 'Escribe tu mensaje.' }[f.name];
      if (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.value.trim())) return 'Revisa el email: falta algo, por ejemplo nombre@correo.com.';
      return '';
    };
    const say = (text, bad) => {
      msg.textContent = text;
      msg.classList.toggle('bad', Boolean(bad));
    };
    fields.forEach((f) => f.addEventListener('input', () => {
      f.removeAttribute('aria-invalid');
      if (msg.classList.contains('bad')) say('');
    }));
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (button.classList.contains('is-busy')) return;
      const wrong = fields.filter((f) => problem(f));
      fields.forEach((f) => (wrong.includes(f) ? f.setAttribute('aria-invalid', 'true') : f.removeAttribute('aria-invalid')));
      if (wrong.length) {
        say(problem(wrong[0]), true);
        wrong[0].focus();
        return;
      }
      button.classList.add('is-busy');
      say('');
      try {
        if (!form.dataset.api) throw new Error('El formulario todavía no está conectado. Escríbenos por email o por WhatsApp.');
        // Sin cabeceras propias: Google solo acepta peticiones sencillas desde otra web.
        const res = await fetch(form.dataset.api, {
          method: 'POST',
          body: JSON.stringify({ method: 'POST', path: 'contacto', body: { ...Object.fromEntries(new FormData(form)), ms: Date.now() - started } }),
        });
        const data = await res.json().catch(() => ({ status: 500 }));
        if (data.status !== 200) throw new Error(data.error || 'No se ha podido enviar. Inténtalo de nuevo; tu mensaje sigue aquí.');
        form.reset();
        const before = label.textContent;
        label.textContent = 'Enviado';
        setTimeout(() => { label.textContent = before; }, 4000);
        say('Gracias. Hemos recibido tu mensaje y te responderemos pronto.');
      } catch (err) {
        say(err.message && err.message !== 'Failed to fetch' ? err.message : 'No se ha podido enviar. Comprueba tu conexión e inténtalo de nuevo; tu mensaje sigue aquí.', true);
      } finally {
        button.classList.remove('is-busy');
      }
    });
  }
})();
