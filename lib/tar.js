// Archivo .tar mínimo para la copia de seguridad descargable.
const BLOCK = 512;

export function tarHeader(name, size, mtime = Date.now()) {
  const h = Buffer.alloc(BLOCK);
  const field = (value, offset, length) => h.write(value, offset, length, 'utf8');
  field(name, 0, 100);
  field('0000644\0', 100, 8);
  field('0000000\0', 108, 8);
  field('0000000\0', 116, 8);
  field(`${size.toString(8).padStart(11, '0')}\0`, 124, 12);
  field(`${Math.floor(mtime / 1000).toString(8).padStart(11, '0')}\0`, 136, 12);
  field('        ', 148, 8);
  field('0', 156, 1);
  field('ustar\0' + '00', 257, 8);
  const sum = h.reduce((a, b) => a + b, 0);
  field(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8);
  return h;
}

export const tarPadding = (size) => Buffer.alloc((BLOCK - (size % BLOCK)) % BLOCK);
export const tarEnd = () => Buffer.alloc(BLOCK * 2);
