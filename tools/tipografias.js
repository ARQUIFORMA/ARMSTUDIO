// Vuelve a crear la colección inicial de tipografías: node tools/tipografias.js
import fs from 'node:fs';
import { fromGoogle } from '../lib/fonts.js';

const EXTRA = ['Playfair Display', 'Cormorant Garamond', 'EB Garamond', 'Lora', 'Libre Baskerville', 'Bodoni Moda', 'Italiana', 'Cinzel', 'Montserrat', 'Poppins', 'Lato', 'Open Sans', 'Work Sans', 'Josefin Sans', 'Manrope', 'DM Sans', 'Great Vibes'];
const ORIGINAL = { jost: 'Jost', dmserif: 'DM Serif Display', raleway: 'Raleway', inter: 'Inter', cormorant: 'Cormorant', mulish: 'Mulish', switzer: 'Switzer' };
const fonts = Object.fromEntries(Object.entries(ORIGINAL).map(([id, name]) => [id, { id, name, original: true, faces: [] }]));
await Promise.all(EXTRA.map(async (name) => {
  const id = name.toLowerCase().replaceAll(' ', '-');
  const faces = await fromGoogle(name);
  fonts[id] = { id, name, faces: faces.map((f) => {
    const file = `${id}-${f.weight.replace(' ', '-')}.woff2`;
    fs.writeFileSync(new URL(`../public/fonts/${file}`, import.meta.url), f.data);
    return { file, weight: f.weight, style: f.style };
  }) };
}));
fs.writeFileSync(new URL('../seed/fonts.json', import.meta.url), JSON.stringify(Object.fromEntries(Object.entries(fonts).sort()), null, 1));
