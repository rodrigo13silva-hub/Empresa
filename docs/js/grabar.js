// Graba el relato completo de una visita, sin cortar por las pausas. Se guarda cada pocos segundos en el teléfono, para no perderlo.
import { addEntry, clock, comunaOf, patchEntry, preciseSpot, removeEntry, siteAt } from './bitacora.js';
import { askPersistence, getBlob, putBlob } from './db.js';
import * as player from './player.js';
import { siteById } from './sitios.js';
import { confirmBox, h, isoDay, pad, shareFile, toast } from './ui.js';
import { zip } from './zip.js';

const SLICE = 5000;
const LONGEST = 30 * 60000;
const SHORTEST = 1500;
const keyOf = (id) => `audio-${id}`;
export const canRecord = !!window.MediaRecorder && !!navigator.mediaDevices?.getUserMedia;
const TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];
const lasted = (ms) => `${Math.floor(ms / 60000)}:${pad(Math.floor(ms / 1000) % 60)}`;

let open = null;
// Abre la grabadora y parte al tiro. hold y release: que Nexus suelte el micrófono y se calle mientras tanto.
export function openRecorder({ hold = () => {}, release = () => {}, onDone = () => {} } = {}) {
  if (open) return open;
  if (!canRecord) { toast('Este teléfono no permite grabar dentro de la app.'); return null; }
  open = record({ hold, release }).catch((err) => { toast(err.name === 'NotAllowedError' ? 'Permite el micrófono para Nexus en los ajustes del teléfono.' : 'No se pudo grabar. Prueba de nuevo.'); return null; })
    .finally(() => { open = null; release(); }).then((row) => { onDone(row); return row; });
  return open;
}

async function record({ hold }) {
  hold();
  const sounded = player.isPlaying(); // Lo que calló Nexus lo retoma él.
  player.pause();
  const time = h('strong', { class: 'rec-time' }, '0:00');
  const level = h('i', {});
  const title = h('p', { class: 'rec-title', role: 'status' }, 'Un momento');
  const finish = h('button', { class: 'rec-end', disabled: true }, 'Terminar');
  const drop = h('button', { class: 'drive-btn' }, 'Descartar');
  const root = h('div', { class: 'recorder', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Grabar la visita' },
    h('header', {}, drop), h('div', { class: 'rec-body' }, title, time, h('div', { class: 'rec-level' }, level),
      h('p', { class: 'rec-help' }, 'Di el cliente y la comuna, qué hiciste, qué pidió y si falta factura o cotización.')), finish);
  document.body.append(root);
  let stream;
  let ctx;
  let meter;
  let lock;
  try {
    await new Promise((done) => { setTimeout(done, 250); }); // El motor de voz demora un poco en soltar el micrófono.
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
    lock = await navigator.wakeLock?.request('screen').catch(() => null);
    const type = TYPES.find((x) => MediaRecorder.isTypeSupported(x));
    const rec = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 32000 });
    const chunks = [];
    const from = Date.now();
    let row = null;
    let trouble = false;
    let cancelled = false;
    // Un guardado a la vez, en orden: el último siempre trae el audio completo.
    let saving = Promise.resolve();
    const spot = preciseSpot().catch(() => null);
    const keep = () => {
      saving = saving.then(async () => {
        if (cancelled || !chunks.length) return;
        row ??= await addEntry({ from, name: `Audio de las ${clock(from)}` });
        await putBlob(keyOf(row.id), new Blob(chunks, { type: rec.mimeType || type || 'audio/webm' }));
        await patchEntry(row.id, { audio: row.id, to: Date.now() });
        trouble = false;
      }).catch(() => { trouble = true; });
      return saving;
    };
    rec.ondataavailable = (e) => { if (e.data.size) { chunks.push(e.data); keep(); } };
    const ended = new Promise((done) => { rec.onstop = done; rec.onerror = done; });
    const end = () => { if (rec.state !== 'inactive') rec.stop(); };
    stream.getAudioTracks()[0].addEventListener('ended', end); // Una llamada puede quitar el micrófono: lo dicho queda.
    rec.start(SLICE);
    askPersistence();
    navigator.vibrate?.(60);
    title.textContent = 'Grabando';
    root.classList.add('live');
    finish.disabled = false;
    finish.onclick = end;
    drop.onclick = async () => { if (await confirmBox('¿Borrar esta grabación?', 'No se puede recuperar.', 'Borrar')) { cancelled = true; end(); } };
    ctx = new AudioContext();
    const listen = ctx.createAnalyser();
    ctx.createMediaStreamSource(stream).connect(listen);
    const wave = new Uint8Array(listen.fftSize);
    meter = setInterval(() => {
      const ms = Date.now() - from;
      time.textContent = lasted(ms);
      listen.getByteTimeDomainData(wave);
      level.style.width = `${Math.min(100, Math.max(...wave.map((v) => Math.abs(v - 128))) * 1.6)}%`;
      if (trouble) title.textContent = 'Grabando, pero el teléfono no está guardando. Revisa el espacio';
      if (ms > LONGEST) end();
    }, 200);
    await ended;
    clearInterval(meter);
    await keep();
    const ms = Date.now() - from;
    if (cancelled || ms < SHORTEST) {
      cancelled = true;
      await saving;
      if (row) await removeEntry(row.id);
      toast(ms < SHORTEST ? 'Fue muy corto, no lo guardé.' : 'Grabación borrada.');
      return null;
    }
    if (!row || trouble) throw new Error('sin espacio');
    navigator.vibrate?.([60, 80, 60]);
    toast(`Visita grabada, ${lasted(ms)}. Quedó en tu ruta de hoy.`);
    // El GPS puede tardar: no se hace esperar a la persona. Solo sugiere el lugar; el nombre lo dice el audio.
    const saved = row.id;
    spot.then(async (at) => { if (at) await patchEntry(saved, { at, comuna: comunaOf(at), cerca: siteAt(at)?.id ?? '' }); }).catch(() => {});
    return row;
  } finally {
    clearInterval(meter);
    stream?.getTracks().forEach((t) => t.stop());
    ctx?.close();
    lock?.release();
    root.remove();
    if (sounded) player.play();
  }
}

const extension = (type) => (type.startsWith('audio/mp4') ? 'm4a' : 'webm');
const fileOf = async (e) => {
  const blob = await getBlob(keyOf(e.audio));
  if (!blob) return null;
  const type = blob.type.split(';')[0];
  return { name: `visita-${isoDay(new Date(e.from))}-${clock(e.from).replace(':', '')}.${extension(type)}`, blob: new Blob([blob], { type }) };
};
const about = (e, name) => { const near = siteById(e.cerca); return `${name}: ${isoDay(new Date(e.from))} ${clock(e.from)}${near ? `, cerca de ${near.nombre}${near.comuna ? ` (${near.comuna})` : ''} [${near.de === 'RYS' ? 'rys' : 'inex'}__${near.id}] según el GPS` : e.comuna ? `, en ${e.comuna}` : ''}${e.text ? `. Anotado: ${e.text}` : ''}`; };
// Uno va tal cual. Varios van juntos en un archivo, con la hora y el lugar de cada uno.
export async function sendAudios(list) {
  const files = [];
  const lines = [];
  for (const e of list) { const f = await fileOf(e); if (f) { files.push(f); lines.push(about(e, f.name)); } }
  if (!files.length) { toast('El audio está en el equipo donde lo grabaste.'); return; }
  try {
    if (files.length === 1) { await shareFile(files[0].blob, files[0].name); return; }
    const text = new Blob([`${lines.join('\n')}\n`], { type: 'text/plain' });
    await shareFile(await zip([...files, { name: 'lugares.txt', blob: text }]), `visitas-${isoDay(new Date(list[0].from))}.zip`);
  } catch { toast('No se pudo enviar.'); }
}
export function audioRow(e) {
  const near = siteById(e.cerca);
  return h('li', { class: 'row' }, h('a', { class: 'row-main', href: `#bitacora/${e.id}` }, h('strong', {}, e.name), h('span', { class: 'detail' }, [near ? `Cerca de ${near.nombre}` : e.comuna, lasted(e.to - e.from)].filter(Boolean).join('. '))));
}
// Para oírlo y mandarlo desde la visita.
export async function audioBox(e, signal) {
  const f = await fileOf(e);
  if (!f) return h('p', { class: 'hint' }, 'El audio está en el equipo donde lo grabaste.');
  const url = URL.createObjectURL(f.blob);
  signal?.addEventListener('abort', () => URL.revokeObjectURL(url), { once: true });
  return h('div', { class: 'audio-box' }, h('audio', { controls: true, src: url, preload: 'metadata' }), h('button', { class: 'btn quiet', type: 'button', onclick: () => sendAudios([e]) }, 'Enviar el audio'));
}
