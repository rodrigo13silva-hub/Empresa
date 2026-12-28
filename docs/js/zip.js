// Junta archivos en un .zip, sin comprimir: el audio ya viene comprimido.
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (bytes) => { let c = ~0; for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };

// Escribe números seguidos, cada uno con su tamaño en bytes: [[valor, tamaño], …].
function record(fields) {
  const view = new DataView(new ArrayBuffer(fields.reduce((n, [, size]) => n + size, 0)));
  let at = 0;
  for (const [value, size] of fields) { if (size === 4) view.setUint32(at, value, true); else view.setUint16(at, value, true); at += size; }
  return new Uint8Array(view.buffer);
}
export async function zip(files, when = new Date()) {
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
  const date = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  const parts = [];
  const index = [];
  let at = 0;
  for (const { name, blob } of files) {
    const data = new Uint8Array(await blob.arrayBuffer());
    const title = new TextEncoder().encode(name);
    const same = [[20, 2], [0x800, 2], [0, 2], [time, 2], [date, 2], [crc(data), 4], [data.length, 4], [data.length, 4], [title.length, 2], [0, 2]];
    const head = record([[0x04034b50, 4], ...same]);
    parts.push(head, title, data);
    index.push(record([[0x02014b50, 4], [20, 2], ...same, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]]), title);
    at += head.length + title.length + data.length;
  }
  const size = index.reduce((n, x) => n + x.length, 0);
  return new Blob([...parts, ...index, record([[0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [at, 4], [0, 2]])], { type: 'application/zip' });
}
