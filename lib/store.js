// Almacén en archivos JSON con escritura atómica. Un solo proceso escribe.
import fs from 'node:fs';
import path from 'node:path';

export function writeAtomic(file, data) {
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, 'w', 0o600);
  try {
    fs.writeSync(fd, data);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
}

const MAX_VERSIONS = 60;

export class Store {
  constructor(dataDir, seedDir) {
    this.dir = dataDir;
    this.seedDir = seedDir;
    this.versionsDir = path.join(dataDir, 'versions');
    this.mediaDir = path.join(dataDir, 'media');
    fs.mkdirSync(this.versionsDir, { recursive: true });
    fs.mkdirSync(this.mediaDir, { recursive: true });
    this.content = this.read('content', () => this.seed('content'));
    this.media = { ...this.seed('media'), ...this.read('media', () => ({})) };
    this.fontsDir = path.join(dataDir, 'fonts');
    fs.mkdirSync(this.fontsDir, { recursive: true });
    this.fonts = { ...this.seed('fonts'), ...this.read('fonts', () => ({})) };
    this.users = this.read('users', () => []);
    this.sessions = this.read('sessions', () => ({}));
    this.requests = this.read('requests', () => []);
    this.settings = {
      showWhatsapp: false,
      whatsapp: '34633311337',
      showPosts: false,
      notifyEmail: '',
      sheetsUrl: '',
      ...this.read('settings', () => ({})),
    };
  }

  seed(name) {
    return JSON.parse(fs.readFileSync(path.join(this.seedDir, `${name}.json`), 'utf8'));
  }

  read(name, fallback) {
    const file = path.join(this.dir, `${name}.json`);
    if (!fs.existsSync(file)) return fallback();
    // Un archivo dañado debe detener el arranque: seguir con datos vacíos los sobrescribiría.
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }

  save(name) {
    let data = this[name];
    if (name === 'media' || name === 'fonts') {
      // Lo que viene con la web no se copia a los datos.
      const seed = this.seed(name);
      data = Object.fromEntries(Object.entries(data).filter(([id]) => !seed[id]));
    }
    writeAtomic(path.join(this.dir, `${name}.json`), JSON.stringify(data, null, 1));
  }

  /** Guarda el contenido nuevo y conserva el anterior como versión recuperable. */
  saveContent(next, who, summary) {
    const id = `${new Date().toISOString().replace(/[:.]/g, '-')}-${Math.random().toString(36).slice(2, 6)}`;
    writeAtomic(
      path.join(this.versionsDir, `${id}.json`),
      JSON.stringify({ date: new Date().toISOString(), who, summary, content: this.content }),
    );
    this.content = next;
    this.save('content');
    const files = fs.readdirSync(this.versionsDir).filter((f) => f.endsWith('.json')).sort();
    for (const old of files.slice(0, Math.max(0, files.length - MAX_VERSIONS))) {
      fs.unlinkSync(path.join(this.versionsDir, old));
    }
  }

  listVersions() {
    return fs
      .readdirSync(this.versionsDir)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .reverse()
      .map((f) => {
        const v = JSON.parse(fs.readFileSync(path.join(this.versionsDir, f), 'utf8'));
        return { id: f.slice(0, -5), date: v.date, who: v.who, summary: v.summary };
      });
  }

  getVersion(id) {
    if (!/^[\w-]+$/.test(id)) return null;
    const file = path.join(this.versionsDir, `${id}.json`);
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  }
}
