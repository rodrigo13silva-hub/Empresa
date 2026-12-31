// Los correos de RYS: los pide a un programa que vive en la cuenta de Google de la persona (correo-lector.js).
// Van directo de su Gmail a su equipo. Nada de lo que dicen se guarda aquí ni pasa por el repositorio.
import { openUrl } from './apps.js';
import { MANIFEST, readerCode } from './correo-lector.js';
import { news, newsSegments } from './data.js';
import { askPersistence, get, put } from './db.js';
import { linked, place } from './equipo.js';
import * as player from './player.js';
import { read } from './reader.js';
import { quotesSection } from './ofrecer.js';
import { waitingMails } from './repaso.js';
import { setSetting, settings } from './settings.js';
import { confirmBox, goBack, h, icon, pickFiles, toast } from './ui.js';
import { plain } from './voice.js';

const DAY = 86400000;
const URL_OK = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
const KEY_OK = /^[0-9a-f]{64}$/;

// --- La conexión. La clave viaja a sus otros equipos solo por el vínculo cifrado o por el código. ---
export const mailbox = async () => { const row = await get('datos', 'correo'); return row && URL_OK.test(row.url) && KEY_OK.test(row.clave) ? row : null; };
export async function request({ url, clave }, body, ms = 25000) {
  if (!navigator.onLine) throw new Error('Sin señal no puedo revisar tus correos.');
  let res;
  try {
    // Sin encabezados propios: así el navegador no pide un permiso previo, que Google no contesta.
    res = await fetch(url, { method: 'POST', body: JSON.stringify({ clave, ...body }), credentials: 'omit', signal: AbortSignal.timeout(ms) });
  } catch { throw new Error('No pude llegar a tu Gmail. Prueba en un rato.'); }
  let data;
  try { data = await res.json(); } catch { throw new Error('Google no dejó pasar a Nexus. Revisa en el lector que «Quién tiene acceso» diga «Cualquier usuario».'); }
  if (data?.error === 'clave') throw new Error('El lector de tu Gmail tiene otra clave. Hay que conectarlo de nuevo.');
  if (!data || data.error) throw new Error('Tu Gmail no respondió bien. Prueba en un rato.');
  return data;
}
async function connect(url, clave) {
  if (!URL_OK.test(url)) throw new Error('Esa dirección no es la del lector. Empieza con script.google.com y termina en /exec.');
  const { cuenta } = await request({ url, clave }, { desde: Date.now() - 3600000 });
  await put('datos', { id: 'correo', url, clave, cuenta: String(cuenta ?? '').slice(0, 100) });
  localStorage.removeItem('correo-clave');
  askPersistence();
}
const shareCode = ({ url, clave }) => `CORREO1.${url.split('/')[5]}.${clave}`;
const fromCode = (text) => { const m = text.trim().match(/^CORREO1\.([\w-]+)\.([0-9a-f]{64})$/); if (!m) throw new Error('Ese no es el código de tus correos.'); return [`https://script.google.com/macros/s/${m[1]}/exec`, m[2]]; };

// --- Ordenar y contar ---
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ' };
export const clean = (s) => String(s ?? '')
  .replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(Number(n)); } catch { return ' '; } }).replace(/&(\w+);/g, (all, n) => ENTITIES[n.toLowerCase()] ?? all)
  .replace(/https?:\/\/\S+|\[(?:cid|image)[^\]]*\]|<mailto:[^>]*>|\S+@\S+\.\w+/gi, ' ')
  .replace(/[\p{Extended_Pictographic}\u034F\u200B-\u200F\uFE0F\uFEFF*_]/gu, '').replace(/[-=]{3,}/g, ' ').replace(/\s+/g, ' ').trim();
// Hasta donde alcance, sin cortar una palabra.
export const cut = (s, max) => { if (s.length <= max) return s; const end = s.slice(0, max).lastIndexOf('. '); return end > max / 2 ? s.slice(0, end + 1) : `${s.slice(0, max).replace(/\s+\S*$/, '').replace(/[,;:]$/, '')}…`; };
export const closed = (s) => (/[.!?…]$/.test(s) ? s : `${s}.`);
export function sender(from) {
  const name = clean(String(from ?? '').replace(/<[^>]*>/g, '').replace(/["']/g, ''));
  if (name) return name.slice(0, 60);
  const host = String(from ?? '').match(/@([\w.-]+)/)?.[1] ?? '';
  return host.split('.').at(-2) ?? 'alguien';
}
export const subjectOf = (m) => cut(clean(m.asunto).replace(/^(?:(?:re|rv|fw|fwd|res)\s*:\s*)+/i, ''), 90);
// Lo escrito en este correo, sin lo que citó de los anteriores ni la firma con sus avisos.
export const ownText = (s) => { const lines = String(s ?? '').split(/\r?\n/); const at = lines.findIndex((l) => /^\s*(?:>|\*?(?:De|From|Enviado el|Enviado desde|Sent)\s*:?\*?[:\s].*(?:@|\d)|El .{5,90}(?:escribi[oó]|<)|-{4,}\s*(?:original|mensaje|forwarded)|_{8,})/i.test(l)); return clean((at > 0 ? lines.slice(0, at) : lines).join('\n').replace(/\n{2,}/g, '. ').replace(/([.!?:,])\. /g, '$1 ')); };

const AUTOMATIC = /no-?_?reply|no-?responder|notification|siidte|instagram|facebook|avisos@|marketing|newsletter|posts-recap|suggestions/i;
export function kindOf(m) {
  const tags = (m.etiquetas ?? []).map(plain).join(' ');
  if (/mailer-daemon|postmaster/i.test(m.de)) return 'rebote';
  if (/^(?:respuesta automatica|automatic reply|auto(?:matic)?[- ]?reply|out of office|fuera de (?:la )?oficina)/.test(plain(m.asunto ?? ''))) return 'aviso';
  if (m.delicado) return 'cuenta';
  if (m.catalogo || /\b(?:clientes|cotizaciones)\b/.test(tags)) return 'cliente';
  if (/\bproveedores\b/.test(tags)) return 'proveedor';
  if (AUTOMATIC.test(m.de)) return 'aviso';
  if (/\b(?:contabilidad|sii|facturas)\b/.test(tags)) return 'contabilidad';
  if (/\bbanco\b/.test(tags)) return 'banco';
  return m.personal ? 'persona' : 'aviso';
}
const GROUPS = [['cliente', 'Clientes'], ['proveedor', 'Proveedores'], ['persona', 'Otras personas'], ['contabilidad', 'Contabilidad y facturas'], ['banco', 'Banco'], ['cuenta', 'Seguridad de tus cuentas'], ['rebote', 'Correos tuyos que no llegaron'], ['aviso', 'Avisos automáticos']];
const TOLD = ['cliente', 'proveedor', 'persona', 'contabilidad', 'banco'];
const URGENT = ['cliente', 'proveedor', 'persona'];
const rank = (m) => GROUPS.findIndex(([k]) => k === m.kind);
export const sorted = (list) => (Array.isArray(list) ? list : []).filter((m) => m && /^[0-9a-f]+$/.test(m.id) && Number.isFinite(m.fecha) && !m.mio).map((m) => ({ ...m, kind: kindOf(m) })).sort((a, b) => rank(a) - rank(b) || b.fecha - a.fecha);

export const WHO = { cliente: 'un cliente', proveedor: 'un proveedor', persona: '', contabilidad: 'contabilidad', banco: 'el banco' };
const many = (n, one, more) => (n === 1 ? `un ${one}` : `${n} ${more}`);
const startOf = (days = 0) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - days); return d.getTime(); };
export function whenText(at, now = new Date()) {
  const d = new Date(at);
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / DAY);
  return days <= 0 ? `hoy a las ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : days === 1 ? 'ayer' : days < 7 ? `el ${d.toLocaleDateString('es-CL', { weekday: 'long' })}` : `el ${d.getDate()} de ${d.toLocaleDateString('es-CL', { month: 'long' })}`;
}
const line = (m, max = 170) => {
  const subject = subjectOf(m);
  const body = cut(clean(m.texto), max);
  return [`${m.catalogo ? 'Contestó el catálogo ' : WHO[m.kind] ? `De ${WHO[m.kind]}, ` : 'De '}${sender(m.de)}, ${whenText(m.fecha)}${subject ? `: ${subject}` : ''}`, body && `Dice: ${body}`].filter(Boolean).map(closed).join(' ');
};

// Manda un catálogo ya confirmado. Devuelve '' si salió, o por qué no: tope, reciente, permiso…, 'duda' si no se alcanzó a saber.
export async function mailCatalog(box, { para, asunto, texto, insistir }) {
  let data;
  try { data = await request(box, { enviar: { para, asunto, texto, insistir } }, 40000); } catch { return 'duda'; }
  return data.enviado === true ? '' : data.motivo ?? 'permiso';
}

// Pide una cotización por correo a la propia casilla, de donde la toma «agentes». Mismas respuestas que mailCatalog.
export async function mailRequest(box, asunto, texto) {
  let data;
  try { data = await request(box, { pedir: { asunto, texto } }, 40000); } catch { return 'duda'; }
  return data.enviado === true ? '' : data.motivo ?? 'permiso';
}
// Las cotizaciones escritas en Borradores, de la más nueva a la más vieja. null: el lector es anterior y no sabe verlas.
export async function quoteDrafts(box) {
  const { cotizaciones } = await request(box, { cotizaciones: true }, 20000);
  if (!Array.isArray(cotizaciones)) return null;
  return cotizaciones.filter((m) => m && Number.isFinite(m.fecha)).map((m) => ({ ...m, correo: String(m.para).match(/[\w.+-]+@[\w.-]+/)?.[0].toLowerCase() ?? '' })).sort((a, b) => b.fecha - a.fecha);
}
export async function acceptQuote(box, { borrador, mensaje, correo }) {
  let data;
  try { data = await request(box, { aceptar: { borrador, mensaje, para: correo } }, 40000); } catch { return 'duda'; }
  return data.enviado === true ? '' : data.motivo ?? 'permiso';
}

// Los catálogos que salieron, con el nombre de la empresa: el correo parte con «Estimados de Tal Empresa:».
export function sentList(data) {
  return (Array.isArray(data.enviados) ? data.enviados : []).filter((m) => m && Number.isFinite(m.fecha)).map((m) => ({
    id: m.id, fecha: m.fecha, rebote: !!m.rebote,
    firma: cut(clean(m.texto).match(/^(?:Estimad[oa]s?|Hola|Buen[oa]s \w+)[, ]+(?:equipo )?(?:de |del )?([^:]{2,60}):/i)?.[1] ?? sender(m.para), 60),
    rubro: clean(m.asunto).match(/·\s*([^·]+)$/)?.[1].trim() ?? '',
  })).sort((a, b) => b.fecha - a.fecha);
}
const andList = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} y ${list.at(-1)}` : list[0] ?? '');
const TOLD_FIRMS = 12; // Más nombres seguidos no se retienen manejando: el resto queda en la pantalla.
export function tellSent(sent, label, total = sent.length) {
  if (!sent.length) return `${label} no ha salido ningún catálogo.`;
  const names = (list) => { const firms = [...new Set(list.map((m) => m.firma))]; return firms.length > TOLD_FIRMS ? `${firms.slice(0, TOLD_FIRMS).join(', ')}, y ${firms.length - TOLD_FIRMS} más que ves en Correos` : andList(firms); };
  const lost = sent.filter((m) => m.rebote);
  const good = sent.filter((m) => !m.rebote);
  const n = Math.max(total, sent.length);
  return [`${label} ${n === 1 ? 'se envió un catálogo' : `se enviaron ${n} catálogos`}${good.length ? `: a ${names(good)}` : ''}.`,
    lost.length && `${lost.length === 1 ? 'Uno no llegó' : `${lost.length} no llegaron`} porque la dirección no existe: ${names(lost)}.`].filter(Boolean).join(' ');
}

// Lo conversado con una empresa, de lo más nuevo a lo más viejo. completo: también se vio lo enviado; busco: había con qué buscar respuestas.
// Un lector instalado antes no sabe de empresas: contesta con los correos recibidos, y de ahí se dejan solo los suyos.
export async function conversation(box, { correo = '', dominio = '', nombre = '' }) {
  const from = correo.toLowerCase();
  const words = (dominio || correo.split('@')[0]).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const data = await request(box, { desde: Date.now() - 365 * DAY, buscar: words || nombre, cliente: { correo, dominio, nombre } }, 15000);
  const whole = Array.isArray(data.cliente);
  const theirs = (m) => { const who = String(m.de).toLowerCase(); return !!from && (who.includes(from) || (!!dominio && who.includes(`@${dominio.toLowerCase()}`))); };
  // El resumen que entrega Gmail puede traer pegado el correo citado.
  const own = (m) => cut(clean(m.texto).replace(/\s*(?:El .{5,90}escribi[oó]:|-{2,}\s*Mensaje original|De: ).*$/i, ''), 200);
  const mensajes = (whole ? data.cliente : (data.correos ?? []).filter(theirs)).filter((m) => m && Number.isFinite(m.fecha))
    .map((m) => ({ id: m.id, fecha: m.fecha, mio: !!m.mio, catalogo: !!m.catalogo, rebote: !!m.rebote, kind: m.mio ? '' : kindOf(m), asunto: subjectOf(m), texto: m.mio ? '' : own(m), rubro: m.catalogo ? clean(m.asunto).match(/·\s*([^·]+)$/)?.[1].trim() ?? '' : '' })).sort((a, b) => b.fecha - a.fecha);
  return { mensajes, completo: whole, envia: !!data.envia, busco: whole ? !!from || mensajes.length > 0 : !!from };
}

let recent = { list: [], at: 0, said: null }; // Los últimos correos dichos, para «léeme el segundo». Solo en memoria.
const remembered = () => (Date.now() - recent.at < 30 * 60000 ? recent.list : []);
const seenAt = () => Number(localStorage.getItem('correo-visto')) || 0;

const TIMES = { hoy: () => ({ desde: startOf() }), ayer: () => ({ desde: startOf(1), hasta: startOf() }), semana: () => ({ desde: Date.now() - 7 * DAY }) };
// Pide los correos y los cuenta. firm: además lo que pasa en la empresa. Devuelve los párrafos para decir en voz alta.
export async function tellMails(box, { when = '', from = '', kind = '', firm = false } = {}) {
  if (kind === 'enviado') return tellCatalogs(box, when);
  const started = Date.now();
  const last = seenAt();
  const span = from ? { desde: started - 60 * DAY, buscar: from } : TIMES[when]?.() ?? (kind ? { desde: started - 7 * DAY } : { desde: Math.max(last || started - 3 * DAY, started - 14 * DAY) });
  // Lo que llegue contando la empresa abarca al menos tres días: si no, repetir la pregunta la dejaría casi vacía.
  if (firm && !when) span.desde = Math.min(span.desde, started - 3 * DAY);
  const data = await request(box, { ...span, empresa: firm || kind === 'pendiente' });
  const all = sorted(data.correos).filter((m) => m.fecha >= span.desde);
  const waiting = sorted(data.pendientes);
  const of = (k) => all.filter((m) => m.kind === k);
  const main = kind === 'pendiente' ? waiting : all.filter((m) => (kind ? m.kind === kind : TOLD.includes(m.kind) || (from && m.kind === 'aviso')));
  const list = main.slice(0, 5);
  const label = kind && kind !== 'pendiente' ? ` de ${GROUPS.find(([k]) => k === kind)[1].toLowerCase()}` : from ? ` de ${from}` : '';
  const span2 = when === 'hoy' ? 'hoy' : when === 'ayer' ? 'ayer' : when === 'semana' || kind ? 'en los últimos siete días' : from ? 'en los últimos dos meses' : firm || !last ? 'en los últimos tres días' : `desde ${whenText(last).replace(/^hoy a/, 'a').replace(/^el/, 'el')}`;
  const parts = [];
  if (kind === 'pendiente') parts.push(main.length ? `Tienes ${many(main.length, 'correo marcado', 'correos marcados')} por responder.` : 'No tienes correos marcados por responder.');
  else parts.push(main.length ? `Te ${main.length === 1 ? 'llegó' : 'llegaron'} ${many(main.length, 'correo importante', 'correos importantes')}${label} ${span2}.` : `No te han llegado correos importantes${label} ${span2}.`);
  parts.push(...list.map((m) => line(m)));
  if (main.length > list.length) parts.push(`Hay ${main.length - list.length} más. Los ves en Correos.`);
  if (!kind && !from) {
    const [bounced, safe] = [of('rebote').length, of('cuenta').length];
    if (firm) {
      const sent = sentList(data);
      if (sent.length) parts.push(tellSent(sent, span2[0].toUpperCase() + span2.slice(1), data.total));
      if (sent.length && !all.some((m) => m.catalogo && m.kind === 'cliente')) parts.push('Nadie ha contestado un catálogo en ese tiempo.');
      const old = waiting.filter((m) => !list.some((x) => x.id === m.id));
      if (old.length) parts.push(`Siguen marcados por responder: ${old.slice(0, 3).map((m) => `${sender(m.de)}, ${whenText(m.fecha)}${subjectOf(m) ? `, por ${subjectOf(m)}` : ''}`).join('; ')}${old.length > 3 ? `; y ${old.length - 3} más` : ''}.`);
    }
    if (bounced) parts.push(`${bounced === 1 ? 'Un correo tuyo no llegó' : `${bounced} correos tuyos no llegaron`} a destino.`);
    if (safe) parts.push(`${safe === 1 ? 'Hay un aviso' : `Hay ${safe} avisos`} de seguridad de tus cuentas. Eso no lo leo en voz alta.`);
  }
  if (firm) {
    const topic = (await news().catch(() => [])).filter((s) => /ropa|textil|leyes|normas/.test(plain([s.titulo, ...(s.claves ?? [])].join(' '))));
    parts.push(...newsSegments(topic, { limit: 2 }).map((s, i) => (i ? s.text : `Y del rubro. ${s.text}`)));
  }
  recent = { list, at: started, said: null };
  if (!kind && !from && when !== 'ayer') localStorage.setItem('correo-visto', String(started));
  return { parts, list };
}
// «¿A quién se le envió hoy?». Si hoy no ha salido nada, cuenta el último envío.
async function tellCatalogs(box, when) {
  const span = TIMES[when]?.() ?? {};
  const data = await request(box, { ...span, desde: when === 'ayer' ? span.desde : startOf(7), catalogos: true });
  const sent = sentList(data);
  if (when === 'ayer') return { parts: [tellSent(sent, 'Ayer', data.total)], list: [] };
  if (when === 'semana') return { parts: [tellSent(sent, 'En los últimos siete días', data.total)], list: [] };
  const today = sent.filter((m) => m.fecha >= startOf());
  const parts = [tellSent(today, 'Hoy')];
  if (!today.length && sent.length) {
    const day = new Date(sent[0].fecha).toDateString();
    const text = whenText(sent[0].fecha);
    parts.push(`El último envío fue ${text}. ${tellSent(sent.filter((m) => new Date(m.fecha).toDateString() === day), 'Ese día')}`);
  }
  return { parts, list: [] };
}
// Una vez al día, cuando ya terminó el envío de la mañana.
export async function catalogsToday(box, now = Date.now()) {
  const today = new Date(now).toDateString();
  if (localStorage.getItem('correo-catalogos') === today) return '';
  const data = await request(box, { desde: startOf(), catalogos: true }, 15000);
  const sent = sentList(data);
  if (!sent.length || now - sent[0].fecha < 10 * 60000) return '';
  return tellSent(sent, 'Hoy', data.total);
}
export const catalogsTold = () => localStorage.setItem('correo-catalogos', new Date().toDateString());
// Lee uno completo: por su número en lo último que se dijo, o por quién lo manda.
export async function readMail(box, { n = 0, from = '' }) {
  if (from) recent = { ...(await tellMails(box, { from })), at: Date.now(), said: null };
  const list = remembered();
  const m = from ? [...list].sort((a, b) => b.fecha - a.fecha)[0] : list.at(n);
  if (!m) return from ? `No encontré correos de ${from} en los últimos dos meses.` : list.length ? 'No te dije tantos correos.' : 'Primero di «mis correos», y después te leo el que quieras.';
  const { correo } = await request(box, { leer: m.id });
  if (correo.delicado) return 'Ese trae una clave o un código, así que no lo leo en voz alta. Ábrelo en Gmail cuando estés detenido.';
  recent.said = m;
  const text = ownText(correo.texto);
  return `${line({ ...m, texto: '' })} ${text ? cut(text, 900) : 'No trae texto. Puede ser una imagen o un archivo.'}`;
}
// Lo nuevo que vale la pena decir sin que lo pidan. La primera vez solo marca desde cuándo.
export async function freshMails(box, { mark = true } = {}) {
  const now = Date.now();
  const last = Math.max(Number(localStorage.getItem('correo-aviso')) || 0, seenAt());
  if (!last) { if (mark) localStorage.setItem('correo-aviso', String(now)); return []; }
  const data = await request(box, { desde: Math.max(last, now - 2 * DAY) }, 15000);
  return sorted(data.correos).filter((m) => m.fecha > last && URGENT.includes(m.kind));
}
export function announceMails(list) {
  localStorage.setItem('correo-aviso', String(Math.max(...list.map((m) => m.fecha))));
  recent = { list, at: Date.now(), said: null };
  const [m] = list;
  return list.length === 1 && m.catalogo ? `Te contestaron un catálogo. Es ${closed(sender(m.de))}` : list.length === 1 ? closed(`Te llegó un correo de ${WHO[m.kind] ? `${WHO[m.kind]}, ` : ''}${sender(m.de)}${subjectOf(m) ? `: ${subjectOf(m)}` : ''}`) : `Te llegaron ${list.length} correos: de ${[...new Set(list.map((x) => sender(x.de)))].slice(0, 3).join(', de ')}.`;
}

// --- Lo que se le dice ---
export const MAIL_PHRASES = ['mis correos', 'qué correos me han llegado', 'correos de hoy', 'correos de clientes', 'correos por responder', 'qué catálogos se enviaron hoy', 'a quién se le envió catálogo', 'me respondió algún cliente', 'léeme el correo', 'léeme el primero', 'léeme el segundo', 'novedades de mi empresa', 'qué hay de nuevo en mi empresa'];
const MAIL = '(?:correos?|mails?|emails?|imeils?|gmail)';
const FIRM = '(?:rys|r y s|r i s|r ese|erre (?:y |i )?ese|errei ?ese|(?:mi|la) (?:empresa|pyme|tienda)|mi negocio)';
const NTH = [/^primer/, /^segund/, /^tercer/, /^cuart/, /^quint/];
export function askMail(raw) {
  const t = plain(raw);
  let m;
  const time = /\b(?:hoy|esta manana|esta tarde)\b/.test(t) ? 'hoy' : /\bayer\b/.test(t) ? 'ayer' : /\bsemana\b/.test(t) ? 'semana' : '';
  // Lo que ya salió. La tilde separa «envió» de «envío», y «le mandó» de «le mando».
  if (/\b(?:enviaron|mandaron|salieron|enviamos|mandamos|(?:ha|han|hemos|hay) (?:enviado|mandado|salido)|(?:enviad|mandad)[oa]s)\b/.test(t) || /(?:envi|mand|sali)ó(?!\p{L})/iu.test(raw)) {
    if (new RegExp(`\\b(?:${MAIL}|catalogos?|agentes)\\b`).test(t) && !/\b(?:me|nos) (?:han |ha )?(?:envi|mand)/.test(t) && /^(?:(?:y|oye|a ver|nexus) )*(?:que|cuales|cuant[oa]s|quien|quienes|a (?:que|quien|quienes|cuant[oa]s|cuales)|dime|cuentame|hoy|ayer|se|ya|hay|los|las|catalogos?|correos?|mails?|agentes)\b/.test(t)) return { do: 'mail', when: time, kind: 'enviado', from: '' };
  }
  if (/\b(?:respondi(?:o|eron)|contest(?:o|aron)|(?:ha|han) (?:respondido|contestado))\b/.test(t) && /\b(?:clientes?|empresas?|catalogos?|alguien|quien)\b/.test(t) && /^(?:(?:y|oye) )?(?:me|nos|que|quien|quienes|algun|alguna|alguien|cuantos|cuales|ha|han|ya|respondi|contest|los|las|dime|hoy)/.test(t)) return { do: 'mail', when: time, kind: 'cliente', from: '' };
  if (/\b(?:mand[aeo]\w*|envi[aeo]\w*|escrib\w+|respond[eo]\w*|redacta\w*|anota\w*|apunta\w*|recuerda\w*|agrega\w*|catalogos?|borr\w+)\b/.test(t) && !/\bpor responder\b|\bme (?:han |ha )?(?:mand|envi|escri|respond)/.test(t)) return null;
  if ((m = t.match(new RegExp(`^(?:lee|leeme|leer|abre|abreme|muestrame|que dice)(?: (?:el|ese|este|la|al))? (?:(primer[oa]?|segund[oa]|tercer[oa]?|cuart[oa]|quint[oa]|ultimo)(?: ${MAIL})?|${MAIL}(?: (?:de|del|que (?:me )?(?:mando|envio)) (.+))?)(?: completo)?$`)))) {
    if (m[2] && !/^(?:hoy|ayer)$/.test(m[2])) return { do: 'readMail', from: m[2].replace(/^(?:el|la|los|las) /, '') };
    if (m[1] && !remembered().length && !new RegExp(`\\b${MAIL}\\b`).test(t)) return null;
    if (!m[1] && /^abre/.test(t)) return null; // «Abre el correo» es la app.
    return { do: 'readMail', n: /^ultimo/.test(m[1] ?? '') ? -1 : Math.max(0, NTH.findIndex((r) => r.test(m[1] ?? 'primero'))) };
  }
  const when = time;
  if (new RegExp(`\\b${MAIL}\\b`).test(t) || /^(?:que|quien|alguien) me (?:han? )?(?:escrito|escribio|respondio|respondido|contesto|contestado)\b/.test(t)) {
    if (!/^(?:(?:y|a ver|oye) )?(?:que|cuales|cuantos|hay|tengo|me|dime|cuentame|lee|leeme|revisa|revisame|ve|mira|mis|los|algun|alguien|quien|informame|nuevos|resumen|resume|resumeme|llego|llegaron|ha|han|muestra|muestrame|correos?|mails?|quiero|novedades)\b/.test(t)) return null;
    const kind = /\bpor responder|sin responder|pendientes?\b/.test(t) ? 'pendiente' : /\bclientes?\b/.test(t) ? 'cliente' : /\bproveedor(?:es)?\b/.test(t) ? 'proveedor' : /\bbancos?\b/.test(t) ? 'banco' : /\b(?:contabilidad|contador|facturas?|impuestos)\b/.test(t) ? 'contabilidad' : '';
    const named = kind || new RegExp(`\\b${FIRM}\\b`).test(t) ? '' : t.match(new RegExp(`${MAIL} (?:nuevos? )?(?:de|del) (.+)$`))?.[1]?.replace(/^(?:el|la|los|las) /, '').replace(/ ?\b(?:hoy|ayer|(?:en |de )?esta (?:semana|manana|tarde)|semana|trabajo|pega|mi)\b/g, '').trim() ?? '';
    return { do: 'mail', when, kind, from: named };
  }
  if (new RegExp(`\\b${FIRM}\\b`).test(t) && /\b(?:novedades|novedad|informacion|informame|informes?|noticias|nuevo|nueva|resumen|al dia|actualizame|que (?:ha )?pasa(?:do)?|como (?:va|esta|anda|vamos)|que hay|cuentame)\b/.test(t) && !/\b(?:hay|tengo|llegar|queda|ir|vamos) (?:a|en|hasta) (?:la|mi) (?:tienda)\b/.test(t)) return { do: 'firm', when };
  return null;
}

// --- La pantalla ---
export const gmailUrl = (box, id) => `https://mail.google.com/mail/?${new URLSearchParams({ authuser: box.cuenta ?? '' })}#all/${id}`;
const step = (title, ...rest) => h('li', {}, h('strong', {}, title), ...rest);
const copy = (label, text) => h('div', { class: 'actions day-line' }, h('button', { class: 'btn quiet', onclick: async () => { try { await navigator.clipboard.writeText(text); toast('Copiado.'); } catch { toast('No se pudo copiar.'); } } }, label));
function newKey() {
  let key = localStorage.getItem('correo-clave') ?? '';
  if (!KEY_OK.test(key)) {
    key = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem('correo-clave', key);
  }
  return key;
}

export async function mailView({ signal, rerender }) {
  const top = (...more) => h('header', { class: 'top' }, h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('todo') }, icon('back')), h('h1', {}, 'Correos'), ...more);
  const box = await mailbox();
  const busy = async (button, work) => {
    button.disabled = true;
    try { await work(); toast('Listo. Ya puedo contarte tus correos.'); rerender(); } catch (err) { toast(err.message); button.disabled = false; }
  };

  if (!box) {
    const key = newKey();
    const url = h('input', { placeholder: 'https://script.google.com/macros/s/…/exec', autocomplete: 'off', spellcheck: false, 'aria-label': 'Dirección del lector' });
    const code = h('input', { placeholder: 'CORREO1…', autocomplete: 'off', spellcheck: false, 'aria-label': 'Código' });
    const photo = async (e) => {
      const button = e.currentTarget;
      const [file] = await pickFiles('image/*', false);
      if (!file) return;
      await busy(button, async () => {
        const text = await (await import('./vincular.js')).readCode(file).catch(() => '');
        if (!text) throw new Error('No pude leer el código en esa foto. Tómala de frente y sin reflejos.');
        await connect(...fromCode(text));
      });
    };
    const join = h('section', {}, h('h2', {}, 'Ya lo conecté en otro equipo'),
      h('p', {}, linked() ? 'Llega solo a este equipo por el vínculo. Si no aparece, usa el código.' : 'En ese equipo entra a Todo, Correos, y toca «Mostrar el código».'),
      h('button', { class: 'btn', onclick: photo }, icon('image'), place === 'teléfono' ? 'Tomarle una foto' : 'Abrir una foto del código'),
      h('form', { class: 'add day-line', onsubmit: (e) => { e.preventDefault(); busy(e.submitter ?? e.target.querySelector('button'), async () => connect(...fromCode(code.value))); } }, code, h('button', { class: 'btn quiet' }, 'Conectar')));
    const first = h('section', {}, h('h2', {}, 'Conectar por primera vez'),
      place === 'teléfono' && h('p', { class: 'hint' }, 'Estos pasos son más cómodos en el computador. Se hacen una sola vez.'),
      h('ol', { class: 'steps' },
        step('Abre un proyecto en Google', 'Entra con la cuenta donde llegan los correos de tu empresa.', h('div', { class: 'actions day-line' }, h('button', { class: 'btn quiet', onclick: () => openUrl('https://script.google.com/home/projects/create') }, icon('link'), 'Abrir Google Apps Script'))),
        step('Pega el lector', 'Borra lo que trae el editor, pega esto y guarda. Lleva tu clave: no lo compartas.', copy('Copiar el lector', readerCode(key))),
        step('Dale el permiso justo', 'En Configuración del proyecto marca «Mostrar el archivo de manifiesto appsscript.json». Vuelve al editor, abre ese archivo, reemplaza todo por esto y guarda.', copy('Copiar el permiso', MANIFEST)),
        step('Publícalo para ti', 'Toca Implementar, Nueva implementación, tipo Aplicación web. Ejecutar como: tú. Quién tiene acceso: Cualquier usuario. Sin tu clave no entrega nada. Google te pedirá permiso y avisará que no verificó la app, porque la acabas de crear: entra a Configuración avanzada y continúa.'),
        step('Pega aquí la dirección', h('form', { class: 'add day-line', onsubmit: (e) => { e.preventDefault(); busy(e.submitter ?? e.target.querySelector('button'), () => connect(url.value.trim(), key)); } }, url, h('button', { class: 'btn' }, 'Conectar')))));
    return h('div', { class: 'page' }, top(),
      h('p', { class: 'meta' }, 'Para que te cuente los correos de tu empresa mientras manejas. Sin costo. Lee, y envía solo los catálogos y cotizaciones que tú confirmas: no mueve ni borra. Van directo de tu Gmail a este equipo.'),
      place === 'teléfono' ? [join, first] : [first, join]);
  }

  const now = h('p', { class: 'meta', role: 'status' }, `Revisando ${box.cuenta || 'tu Gmail'}…`);
  const slot = h('div', {});
  // Lo que falta contestar, con lo que se decidió hablando. Tocarlo abre la conversación en Gmail, donde está el borrador.
  const replies = h('div', {});
  const upgrade = h('div', {});
  const quotes = h('div', {});
  const loadReplies = async () => {
    const { list, completo } = await waitingMails(box);
    if (signal.aborted) return;
    if (!completo) askUpgrade();
    const say = { lista: 'Aprobada. Revísala y toca Enviar en Gmail', cambio: 'Falta escribir en Gmail lo que dictaste', luego: 'Te lo recuerdo otro día' };
    const row = (m) => h('li', { class: 'row' }, h('div', {},
      h('a', { class: 'row-main', target: '_blank', rel: 'noopener', href: gmailUrl(box, m.hilo ?? m.id) }, h('strong', {}, sender(m.de)), h('span', {}, subjectOf(m) || 'Sin asunto'), h('span', { class: 'source' }, `${whenText(m.fecha)}. ${say[m.decision] ?? (m.borrador ? 'Tiene respuesta redactada' : completo ? 'Sin respuesta redactada' : 'Por responder')}`)),
      m.nota && h('p', {}, m.nota), m.nota && copy('Copiar lo que dicté', m.nota)));
    const group = (title, rows) => rows.length > 0 && h('section', {}, h('h2', {}, title), h('ul', { class: 'rows' }, rows.map(row)));
    replies.replaceChildren(...[group('Revisadas, falta enviarlas', list.filter((m) => ['lista', 'cambio'].includes(m.decision))), group('Por contestar', list.filter((m) => ['', 'luego'].includes(m.decision))),
      list.some((m) => m.decision !== 'hecha') && h('p', { class: 'hint' }, 'Di «revisemos los correos» y los vemos de a uno. Si el celular abre Gmail sin mostrar la conversación, la respuesta está en Borradores.')].filter(Boolean));
  };
  // Cambia el lector y la clave en el mismo proyecto de Google, sin empezar de cero.
  const askUpgrade = () => {
    const key = newKey();
    const test = h('button', { class: 'btn', onclick: () => busy(test, () => connect(box.url, key)) }, 'Ya lo pegué, probar');
    upgrade.replaceChildren(h('section', {}, h('h2', {}, 'Actualizar el lector'),
      h('p', {}, 'El lector nuevo lee las respuestas redactadas y envía un catálogo, una cotización o un pedido a «agentes» solo cuando tú lo confirmas. No mueve ni borra. Trae una clave nueva, y la anterior deja de servir.'),
      h('ol', { class: 'steps' },
        step('Copia el lector', 'Lleva tu clave: no lo compartas.', copy('Copiar el lector', readerCode(key))),
        step('Pégalo en tu proyecto', 'Abre el mismo proyecto que creaste, borra lo que hay en Código.gs, pega y guarda.', h('div', { class: 'actions day-line' }, h('button', { class: 'btn quiet', onclick: () => openUrl('https://script.google.com/home') }, icon('link'), 'Abrir mis proyectos'))),
        step('Cambia el permiso', 'En Configuración del proyecto marca «Mostrar el archivo de manifiesto appsscript.json». Abre ese archivo en el editor, reemplaza todo por esto y guarda.', copy('Copiar el permiso', MANIFEST)),
        step('Publica la versión nueva', 'Toca Implementar, Administrar implementaciones, el lápiz, y en Versión elige «Nueva versión». Luego toca Implementar y acepta el permiso que pide Google.'),
        step('Pruébalo', h('div', { class: 'actions day-line' }, test)))));
  };
  const listen = h('button', { class: 'btn', disabled: true }, icon('play'), 'Escuchar');
  const load = async () => {
    try {
      const data = await request(box, { desde: Date.now() - 7 * DAY, catalogos: true });
      if (signal.aborted) return;
      if (!data.envia) askUpgrade();
      const mails = sorted(data.correos);
      const row = (m) => h('li', { class: 'row' }, h('a', { class: 'row-main', target: '_blank', rel: 'noopener', href: gmailUrl(box, m.id) },
        h('strong', {}, sender(m.de)), h('span', {}, m.delicado ? 'Trae una clave o un código. Ábrelo en Gmail.' : subjectOf(m) || 'Sin asunto'), h('span', { class: 'source' }, whenText(m.fecha))));
      const group = (title, list) => list.length > 0 && h('section', {}, h('h2', {}, title), h('ul', { class: 'rows' }, list.map(row)));
      now.textContent = `${box.cuenta}. Últimos siete días${data.mas ? ', los 30 más nuevos' : ''}.`;
      const sent = sentList(data);
      const out = sent.length > 0 && h('section', {}, h('h2', {}, `Catálogos enviados: ${data.total ?? sent.length}`),
        h('ul', { class: 'rows' }, sent.map((m) => h('li', { class: 'row' }, h('div', { class: 'row-main' }, h('strong', {}, m.firma), m.rubro && h('span', {}, m.rubro), h('span', { class: 'source' }, `${whenText(m.fecha)}${m.rebote ? '. No llegó: la dirección no existe' : ''}`))))));
      slot.replaceChildren(...[...GROUPS.map(([k, title]) => group(title, mails.filter((m) => m.kind === k))), out].filter(Boolean));
      if (!slot.firstChild) slot.append(h('p', { class: 'hint' }, 'No han llegado correos.'));
      listen.disabled = false;
    } catch (err) { if (signal.aborted) return; now.textContent = err.message; if (/otra clave/.test(err.message)) askUpgrade(); }
  };
  listen.addEventListener('click', async () => {
    listen.disabled = true;
    try { const { parts } = await tellMails(box, { firm: true }); if (!signal.aborted) { player.pause(); read({ title: 'Correos', segments: parts }); } } catch (err) { toast(err.message); }
    listen.disabled = false;
  });
  const reveal = h('div', {});
  const show = h('button', { class: 'btn quiet', onclick: async () => {
    const canvas = h('canvas', { class: 'qr code', role: 'img', 'aria-label': 'Código para conectar los correos' });
    try { await (await import('./vincular.js')).drawCode(canvas, shareCode(box)); } catch { toast('No se pudo dibujar el código. Usa «Copiar código».'); }
    reveal.replaceChildren(canvas, h('p', { class: 'hint' }, 'En tu otro equipo entra a Todo, Correos, y tómale una foto. Quien tenga este código puede leer tus correos: no se lo muestres a nadie.'), copy('Copiar código', shareCode(box)), h('button', { class: 'btn quiet', onclick: () => reveal.replaceChildren(show) }, 'Ocultar'));
  } }, 'Mostrar el código');
  reveal.append(show);
  load();
  quotesSection(box, signal).then((s) => quotes.replaceChildren(s)).catch(() => {});
  loadReplies().catch(() => {}); // Si falla, load() ya dice por qué.
  return h('div', { class: 'page' }, top(listen), now, quotes, replies, slot, upgrade,
    h('section', {}, h('h2', {}, 'Por voz'),
      h('p', {}, 'Di «revisemos los correos», «mis correos», «léeme el segundo», «a quién se le enviaron catálogos hoy», «¿me respondió algún cliente?» o «novedades de mi empresa».'),
      h('label', { class: 'field' }, h('span', {}, 'Correos de clientes, proveedores y personas, y los catálogos del día'), h('select', { onchange: (e) => setSetting('mails', e.target.selectedIndex === 0) }, [[true, 'Avisarme cuando lleguen'], [false, 'Solo cuando pregunte']].map(([v, text]) => h('option', { selected: settings().mails === v }, text))))),
    h('section', {}, h('h2', {}, 'Usarlo en otro equipo'), reveal),
    h('div', { class: 'actions end' }, h('button', { class: 'text danger', onclick: async () => {
      if (!await confirmBox('¿Desconectar tus correos?', 'Nexus deja de leerlos en todos tus equipos vinculados. Para cerrar también la puerta en Google, borra el proyecto en script.google.com.', 'Desconectar')) return;
      await put('datos', { id: 'correo', url: '', clave: '' });
      rerender();
    } }, 'Desconectar')));
}
