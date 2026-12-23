// Avisos opcionales de cada solicitud: email (Resend) y hoja de Google (Apps Script).
const LINE = (r) => `Nombre: ${r.name}\nEmail: ${r.email}\n\n${r.message}`;

async function post(url, body, headers = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

export async function notify(request, settings, env = process.env) {
  const jobs = [];
  if (settings.notifyEmail && env.RESEND_API_KEY) {
    jobs.push(post('https://api.resend.com/emails', {
      from: env.MAIL_FROM || 'ARM Studio <onboarding@resend.dev>',
      to: [settings.notifyEmail],
      reply_to: request.email,
      subject: `Nueva solicitud de ${request.name.replace(/[\r\n]+/g, ' ')}`,
      text: LINE(request),
    }, { Authorization: `Bearer ${env.RESEND_API_KEY}` }));
  }
  if (settings.sheetsUrl) {
    // El apóstrofo evita que la hoja interprete el texto como fórmula.
    const safe = (s) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);
    jobs.push(post(settings.sheetsUrl, { fecha: request.date, nombre: safe(request.name), email: safe(request.email), mensaje: safe(request.message) }));
  }
  const results = await Promise.allSettled(jobs);
  return results.filter((r) => r.status === 'rejected').map((r) => r.reason.message);
}
