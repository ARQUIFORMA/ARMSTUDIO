import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './lib/app.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const { handle, auth } = createApp({
  dataDir: process.env.DATA_DIR || path.join(root, 'data'),
  seedDir: path.join(root, 'seed'),
  publicDir: path.join(root, 'public'),
  trustProxy: process.env.TRUST_PROXY === '1',
  siteUrl: (process.env.SITE_URL || '').replace(/\/+$/, ''),
});
const port = Number(process.env.PORT) || 3000;
http.createServer(handle).listen(port, () => {
  console.log(`ARM Studio en http://localhost:${port}`);
  if (auth.needsSetup()) console.log(`Crea el administrador en http://localhost:${port}/panel con el código: ${auth.setupCode}`);
});
