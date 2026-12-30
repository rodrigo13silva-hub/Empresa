// Cifra el resumen diario para que lo abran solo los equipos de la persona.
// Uso: node herramientas/boletin/cifrar.mjs datos.json archivo-de-clave salida.txt
// Si el archivo de la clave no existe, la crea. La clave nunca va en este repositorio.
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';

export const newKey = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
// De la edición solo viaja lo que se escucha.
export const edition = ({ fecha, titulo, capitulos }, at = Date.now()) => ({ v: 1, at, fecha, titulo, capitulos });
export async function seal(clave, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey('raw', Buffer.from(clave, 'base64url'), 'AES-GCM', false, ['encrypt']);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode('boletin') }, key, gzipSync(JSON.stringify(value)));
  return Buffer.concat([iv, Buffer.from(data)]).toString('base64');
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [from, keyFile, to] = process.argv.slice(2);
  if (!to) { console.error('Uso: cifrar.mjs datos.json archivo-de-clave salida.txt'); process.exit(1); }
  if (!existsSync(keyFile)) writeFileSync(keyFile, newKey(), { mode: 0o600 });
  writeFileSync(to, await seal(readFileSync(keyFile, 'utf8').trim(), edition(JSON.parse(readFileSync(from, 'utf8')))));
  console.log('Listo.');
}
