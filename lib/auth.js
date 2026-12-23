import crypto from 'node:crypto';

const DAY = 24 * 60 * 60 * 1000;
const SESSION_MS = 14 * DAY;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const scrypt = (password, salt) =>
  new Promise((resolve, reject) =>
    crypto.scrypt(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  );

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('hex')}:${(await scrypt(password, salt)).toString('hex')}`;
}

export async function checkPassword(password, stored) {
  const [salt, key] = stored.split(':');
  const expected = Buffer.from(key, 'hex');
  return crypto.timingSafeEqual(await scrypt(password, Buffer.from(salt, 'hex')), expected);
}

// Se compara contra esta clave cuando el usuario no existe, para que la respuesta tarde lo mismo.
const DUMMY = `${'00'.repeat(16)}:${'00'.repeat(64)}`;

export const normalizeUser = (s) => String(s ?? '').trim().toLowerCase();

export class Auth {
  constructor(store) {
    this.store = store;
    this.failures = new Map();
    this.setupCode = process.env.SETUP_CODE || crypto.randomBytes(4).toString('hex');
  }

  needsSetup() {
    return this.store.users.length === 0;
  }

  blocked(key) {
    const f = this.failures.get(key);
    if (!f) return false;
    if (Date.now() - f.first > 15 * 60 * 1000) {
      this.failures.delete(key);
      return false;
    }
    return f.count >= 8;
  }

  fail(key) {
    if (this.failures.size > 5000) this.failures.clear();
    const f = this.failures.get(key) ?? { count: 0, first: Date.now() };
    f.count += 1;
    this.failures.set(key, f);
  }

  async login(username, password, ip) {
    const name = normalizeUser(username);
    const keys = [`ip:${ip}`, `user:${name}:${ip}`];
    if (keys.some((k) => this.blocked(k))) return { error: 'blocked' };
    const user = this.store.users.find((u) => u.username === name);
    const ok = await checkPassword(String(password ?? ''), user?.password ?? DUMMY);
    if (!user || !ok) {
      keys.forEach((k) => this.fail(k));
      return { error: 'invalid' };
    }
    keys.forEach((k) => this.failures.delete(k));
    return { token: this.createSession(user.id), user };
  }

  createSession(userId) {
    const token = crypto.randomBytes(32).toString('base64url');
    const now = Date.now();
    for (const [k, s] of Object.entries(this.store.sessions)) {
      if (s.expires < now) delete this.store.sessions[k];
    }
    this.store.sessions[sha(token)] = { userId, expires: now + SESSION_MS };
    this.store.save('sessions');
    return token;
  }

  userFor(token) {
    if (!token) return null;
    const session = this.store.sessions[sha(token)];
    if (!session || session.expires < Date.now()) return null;
    return this.store.users.find((u) => u.id === session.userId) ?? null;
  }

  logout(token) {
    if (!token) return;
    delete this.store.sessions[sha(token)];
    this.store.save('sessions');
  }

  dropSessions(userId, exceptToken) {
    const keep = exceptToken ? sha(exceptToken) : null;
    for (const [k, s] of Object.entries(this.store.sessions)) {
      if (s.userId === userId && k !== keep) delete this.store.sessions[k];
    }
    this.store.save('sessions');
  }
}

export const publicUser = (u) => ({
  id: u.id,
  name: u.name,
  username: u.username,
  role: u.role,
  seesRequests: u.role === 'admin' || Boolean(u.seesRequests),
});

export const cookie = (token, secure) =>
  `arm_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? SESSION_MS / 1000 : 0}${secure ? '; Secure' : ''}`;
