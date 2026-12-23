// npm start: la web completa en este ordenador, con Google y GitHub de mentira. Nada se guarda al cerrar.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { serve, world } from './simulador.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arm-'));
const w = world(dir);
fs.rmSync(dir, { recursive: true });
const port = Number(process.env.PORT) || 3000;
serve(w).listen(port, () => console.log(`Web:   http://localhost:${port}/ARMSTUDIO/\nPanel: http://localhost:${port}/ARMSTUDIO/panel/\nCódigo de instalación: ${w.code}`));
