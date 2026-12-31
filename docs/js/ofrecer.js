// Ofrecerle algo a un cliente sin tocar la pantalla: encontrarlo, mandarle el catálogo, pedir su cotización con la ganancia
// que diga la persona, y aceptar la que está lista. Nada sale sin que la persona lo confirme después de oír a quién y qué.
import { openUrl } from './apps.js';
import { catalogFor, catalogName, dayOf, HOW, canSend, sendLinks } from './catalogos.js';
import { matchProducts } from './captar.js';
import { acceptQuote, conversation, gmailUrl, mailbox, mailCatalog, mailRequest, quoteDrafts } from './correo.js';
import { get, put } from './db.js';
import { pesos } from './empresa.js';
import { takeNumber } from './numeros.js';
import { aroundText, choose, costs, envio, findFirm, reached, requestText, sendRequest, setMarks, untouched } from './prospectos.js';
import { search } from './sitios.js';
import { h, isoDay, toast } from './ui.js';
import { contactOf } from './visita.js';
import { plain } from './voice.js';

const REST = 60 * 86400000; // A una empresa no se le vuelve a escribir en frío antes de dos meses.
const KEEP = 45 * 60000; // Hasta cuándo «envíale un catálogo» se refiere al último cliente encontrado.
const IVA = 0.19;

// --- Lo que contesta la persona ---
const NOT = /^(?:no\b|nop\b|cancela|deja(?:lo|la|melo)?\b|mejor no|todavia no|aun no|despues|mas (?:tarde|rato)|para despues|nada|olvida)/;
// Para enviar no basta un «ya» suelto, que también se dice sin querer.
export const agrees = (said) => { const t = plain(said); return !NOT.test(t) && /^(?:(?:ya|dale|bueno|ok|oye|perfecto) )*(?:si|sip|sipo|dale|claro|correcto|por supuesto|bueno|ok|perfecto|hagale|envi\w+|mand\w+|acept\w+|aprueb\w+|pide(?:la|sela|lo|selo)?|confirm\w+|de acuerdo|esta bien|asi esta bien)\b/.test(t) && !/\b(?:no|pero|espera)\b/.test(t); };
const ANOTHER = /^(?:(?:no|ya|mejor) )*(?:(?:busca|dame|dime|muestra|pasa)\w* )?(?:a |al |el )?(?:otr[oa]|siguiente|el que sigue)\b/;
// «Ponle 60», «súmale 19», «súbela a 55 en los pantalones». null si no habla de la ganancia.
export function marginSaid(said) {
  const t = plain(said).replace(/\bpor ?ciento\b/g, ' ').replace(/\s+/g, ' ').trim();
  const words = t.split(' ');
  const at = words.findIndex((w, i) => takeNumber(words, i) && !['un', 'una', 'uno'].includes(w));
  if (at < 0) return null;
  const { n, next } = takeNumber(words, at);
  const lead = words.slice(0, at).join(' ');
  const about = /\b(?:ganancia|margen|porcentaje|utilidad)\b/.test(t) || /por ?ciento|%/.test(said.toLowerCase());
  const add = /\b(?:suma(?:le|r|me)?|agrega(?:le|r)?|aumenta(?:le|r)?|mas)\b/.test(lead) && !/\b(?:a|al|en) *$/.test(lead);
  const less = /\b(?:quita(?:le)?|resta(?:le)?|baja(?:le|la|lo)?|descuenta(?:le)?|menos)\b/.test(lead) && !/\b(?:a|al)$/.test(lead);
  const set = /\b(?:pon(?:le|lo|la|er|erle)?|deja(?:lo|la|le)?|sube(?:le|la|lo)?|baja(?:le|la|lo)?|cambia(?:le|la|lo)?|que sea|usa|aplica(?:le)?|con|al?)\b/.test(lead);
  if (!(add || less || set || about || (at === 0 && next === words.length)) || n < 1 || n > 300) return null;
  const nth = t.match(/\b(?:al|a la|el|la|del) (primer[oa]?|segund[oa]|tercer[oa]?|cuart[oa]|ultim[oa])\b/)?.[1];
  const rest = nth ? '' : words.slice(next).join(' ').match(/^(?:de (?:ganancia|margen|utilidad) )?(?:a|en|para) (?:el |la |los |las |lo de )?(.+)$/)?.[1] ?? '';
  return { n, how: less ? 'menos' : add ? 'mas' : 'fija', nth: nth ? (/^ult/.test(nth) ? -1 : ['prim', 'segu', 'terc', 'cuar'].findIndex((k) => nth.startsWith(k))) : null, what: /^(?:tod[oa]s?|la cotizacion|ganancia)$/.test(rest) ? '' : rest };
}

// --- El último cliente encontrado ---
let hunt = { list: [], i: 0, at: 0 };
const fresh = () => Date.now() - hunt.at < KEEP && hunt.list.length > 0;
export const hunting = () => (fresh() ? hunt.list[hunt.i] : null);
export const remember = (list) => { hunt = { list, i: 0, at: Date.now() }; };
const rested = (e) => !e.last || Date.now() - Date.parse(`${e.last}T12:00`) > REST;
// Los nuevos primero, y entre ellos los que se pueden contactar. Si no queda ninguno, uno conocido con el que no se ha hablado en dos meses.
export function reachable({ list, known }, old = false) {
  const some = untouched(list);
  const able = (l) => [...l.filter((e) => e.correo), ...l.filter((e) => !e.correo && canSend(e))];
  const isNew = able(some.filter((e) => !e.last));
  const before = able([...known.filter((e) => !['pedida', 'no'].includes(e.mark?.s)), ...some.filter((e) => e.last)].filter(rested));
  return old ? [...before, ...isNew] : [...isNew, ...before];
}
const where = (e) => [e.nombre, e.comuna].filter(Boolean).join(', de ');

// talk: lo que presta el asistente: ask, say, offer, show, stopped, keep (deja la empresa como el último lugar), other (cumple otra orden).
// Presenta de a un cliente. Devuelve cuando la persona elige, lo deja o pide otra cosa.
export async function present(found, order, place, talk) {
  if (order.more && fresh() && !order.comuna && !order.here && !order.rubro) hunt = { ...hunt, i: (hunt.i + 1) % hunt.list.length, at: Date.now() };
  else {
    const list = reachable(found, order.old);
    if (!list.length) { await talk.say(`No encontré ${order.rubro ? `empresas de ${order.rubro.toLowerCase()}` : 'clientes nuevos'} con correo o WhatsApp ${place}. Dime otra comuna y busco ahí.`); return; }
    remember(list);
  }
  for (let turns = 0; turns < 12; turns++) {
    const e = hunting();
    if (!e) return;
    talk.keep(e);
    const cat = catalogName(catalogFor(e));
    const how = e.correo ? 'correo' : 'whatsapp';
    const status = !e.last && !e.estado ? 'Es nuevo para ti.' : e.last ? `Ya lo conoces, y no le escribes desde el ${dayOf(e.last)}.` : 'Ya lo conoces, y no tengo que le hayas escrito.';
    const said = await talk.ask(`Encontré ${e.nombre}. ${aroundText({ ...e, spot: undefined }) || e.comuna}. ${status} ¿Le envío el catálogo de ${cat} ${HOW[how]}, o busco otro?`);
    if (talk.stopped()) return;
    const t = plain(said);
    if (!t) { await talk.say('Lo dejo a mano. Di «envíale un catálogo» cuando quieras.'); return; }
    if (ANOTHER.test(t)) { hunt = { ...hunt, i: (hunt.i + 1) % hunt.list.length, at: Date.now() }; if (hunt.i === 0) await talk.say(hunt.list.length > 1 ? 'Esos eran todos. Vuelvo al primero.' : 'No tengo otro ahí.'); if (hunt.list.length === 1) return; continue; }
    if (NOT.test(t)) { await talk.say('Listo, no le envío nada.'); return; }
    if (await talk.other(said)) return;
    if (agrees(said)) { await sendCatalog({ how, cat: catalogFor(e), name: '', sure: true }, talk); return; }
    await talk.say('No te entendí. No le envié nada. Di «envíale un catálogo» o «busca otro cliente».');
    return;
  }
}

// ¿De quién se habla? La nombrada, la segunda de la lista, la que está a la vista o la última encontrada.
async function firmOf(order, talk, question) {
  if (order.nth !== undefined) {
    const e = fresh() ? hunt.list[order.nth] : null;
    if (!e) await talk.say('No tengo esa en la última lista. Dime el nombre.');
    else hunt = { ...hunt, i: order.nth, at: Date.now() };
    return e;
  }
  let { name } = order;
  if (!name) {
    // Manda lo último de lo que se habló: si después de encontrarla se preguntó por otra, es esa otra.
    const last = talk.last();
    const e = talk.visible() ?? (last && last.id !== hunting()?.id ? null : hunting());
    if (e) return e;
    if (last && ['Inex', 'APR'].includes(last.de)) { await talk.say(`${last.nombre} no es cliente de tu empresa de ropa. Dime a quién.`); return null; }
    if (last) { const known = await findFirm({ id: last.id }) ?? await findFirm({ name: last.nombre }); if (known) return known; }
    name = await talk.ask(question);
    if (!name || talk.stopped()) return null;
    name = name.replace(/^(?:a|al|para)\s+/i, '');
  }
  const near = fresh() && hunt.list.find((e) => plain(e.nombre) === plain(name));
  const e = near || await findFirm({ name });
  if (e) return e;
  const site = search(name);
  if (site.sure && site.hits.length === 1 && (await contactOf(site.hits[0])).baja) { await talk.say(`${site.hits[0].nombre} pidió no recibir más contactos.`); return null; }
  await talk.say(site.sure && ['Inex', 'APR'].includes(site.hits[0]?.de) ? `${site.hits[0].nombre} es de tu otro trabajo, así que no le ofrezco lo de RYS.` : `No encontré ${name} entre las empresas de RYS. Puedes pedirme que busque por comuna.`);
  return null;
}

const WHY = {
  tope: 'Hoy ya salieron diez desde aquí, que es el máximo del día.', permiso: '', repetido: 'Acabo de mandárselo, así que no lo repito.', ocupado: 'Tu Gmail está ocupado. Prueba en un minuto.',
  gmail: 'Gmail no lo dejó salir.', datos: 'Algo del correo no calza, así que no lo mandé.', duda: 'No alcancé a saber si salió. Antes de repetirlo, mira en Enviados.',
};
// Manda el catálogo. sure: ya se dijo a quién, cuál y por dónde, y la persona dijo que sí.
export async function sendCatalog(order, talk) {
  const texts = await envio();
  if (!texts) { await talk.say('Falta el mensaje para tus clientes. Viene en el archivo del directorio: ábrelo en Clientes.'); return; }
  const e = await firmOf(order, talk, '¿A qué empresa se lo envío?');
  if (!e || talk.stopped()) return;
  talk.keep(e);
  const box = await mailbox();
  const cat = order.cat || catalogFor(e);
  const links = sendLinks(e, cat, texts);
  let how = order.how || (links.correo ? 'correo' : 'whatsapp');
  if (!links[how]) {
    const other = how === 'correo' ? 'whatsapp' : 'correo';
    if (!links[other]) { await talk.say(`No tengo correo ni celular de ${e.nombre}.${e.telefono ? ' Tengo un teléfono fijo: di «llámalo».' : ''}`); return; }
    if (order.how) await talk.say(`No tengo su ${how === 'correo' ? 'correo' : 'WhatsApp'}, pero sí ${other === 'correo' ? 'su correo' : 'su celular'}.`);
    how = other;
    order = { ...order, sure: false };
  }
  // Lo que se sabe aquí, y lo que dice Gmail ahora mismo: ahí aparece también lo que envió «agentes».
  let last = (await reached())(e);
  let writes = false;
  if (box && e.correo) {
    talk.show('Un momento', `Reviso si ya le escribimos a ${e.nombre}`);
    const past = await conversation(box, { correo: e.correo }).catch(() => null);
    if (talk.stopped()) return;
    writes = !!past?.envia;
    if (past?.mensajes.some((m) => m.rebote) && how === 'correo') { await talk.say(`El correo que tengo de ${e.nombre} no existe: el último que le mandamos rebotó.${links.whatsapp ? ' Puedo dejarte el WhatsApp: di «envíale el catálogo por WhatsApp».' : ''}`); return; }
    const mine = past?.mensajes.find((m) => m.mio)?.fecha;
    if (mine) last = [last, isoDay(new Date(mine))].sort().at(-1);
  }
  const recent = !!last && !rested({ last });
  if (recent) {
    if (!agrees(await talk.ask(`Ojo: a ${e.nombre} ya le escribiste el ${dayOf(last)}, hace menos de dos meses. ¿Le mando igual el catálogo de ${catalogName(cat)} ${HOW[how]}?`))) { if (!talk.stopped()) await talk.say('Entonces no se lo mando.'); return; }
  } else if (!order.sure && !agrees(await talk.ask(`Le mando el catálogo de ${catalogName(cat)} a ${where(e)}, ${HOW[how]}. ¿Lo envío?`))) { if (!talk.stopped()) await talk.say('Entonces no lo envío.'); return; }
  if (talk.stopped()) return;
  const mark = () => setMarks([e.id], { s: 'catalogo', at: Date.now(), por: how, cat });
  if (how === 'correo' && writes) {
    talk.show('Enviando', `Catálogo de ${catalogName(cat)} para ${e.nombre}`);
    const fail = await mailCatalog(box, { para: e.correo, asunto: texts.asunto.replaceAll('{empresa}', e.nombre).replaceAll('{catalogo}', catalogName(cat)), texto: links.texto, insistir: recent });
    if (!fail) { await mark(); await talk.say(`Listo, le envié el catálogo de ${catalogName(cat)} a ${e.nombre}.`); return; }
    if (fail === 'reciente') { await talk.say(`Gmail muestra un envío a ${e.nombre} en los últimos dos meses, así que no lo mandé.`); return; }
    if (WHY[fail]) { await talk.say(WHY[fail]); return; }
  }
  // Sin permiso de envío, o por WhatsApp, lo último es de la persona.
  await talk.offer(`Toca para abrir ${how === 'correo' ? 'el correo' : 'WhatsApp'}`, `Te dejo el mensaje escrito para ${e.nombre}`, async () => { await mark(); openUrl(links[how]); },
    { more: `Cuando estés detenido, toca Enviar.${how === 'correo' && box ? ' Para que lo mande yo solo, actualiza el lector en Correos.' : ''}` });
}

// --- La cotización ---
let list = null;
export async function products() {
  list ??= await fetch('catalogos/productos.json').then((r) => r.json()).catch(() => null);
  return list ?? {};
}
const round = (n) => Math.round(n);
// El valor de un producto. «Polera, hombre y mujer · mujer, manga corta» es una variante: se toma la que más calza con lo dicho, y se nombra al decir el precio.
function valueOf(name, said, money) {
  if (money[name]) return { value: money[name], variant: '' };
  const t = ` ${plain(said.replace(/\bm\/c\b/gi, 'manga corta').replace(/\bm\/l\b/gi, 'manga larga'))} `;
  const hits = (label) => label.split(', ').filter((x) => t.includes(` ${plain(x)} `) || (x === 'mujer' && / (?:mujeres|damas?) /.test(t)) || (x === 'hombre' && / (?:hombres|varon(?:es)?) /.test(t))).length;
  const some = Object.keys(money).filter((k) => k.startsWith(`${name} · `)).map((k) => k.slice(name.length + 3)).map((label) => ({ label, n: hits(label) })).sort((a, b) => b.n - a.n);
  return some.length ? { value: money[`${name} · ${some[0].label}`], variant: some[0].label } : { value: null, variant: '' };
}
const priced = (row, pct) => ({ ...row, pct, price: round(row.cost * (1 + pct / 100)) });
// Cada producto con su cantidad, color, costo, precio y ganancia. La ganancia es sobre el costo, igual que en el Mapa de Clientes.
export function quoteRows(said, all, cat, money) {
  const { items, rest } = matchProducts(said, all, cat);
  return { rest, rows: items.map(({ item, qty, others, color = '', words = '' }) => {
    // Sin costo del primero, uno igual de parecido que sí lo tenga evita dejarlo a ciegas.
    const best = valueOf(item.name, words, money).value ? item : others.find((o) => valueOf(o.name, words, money).value) ?? item;
    const { value, variant } = valueOf(best.name, words, money);
    const [cost, price] = value ?? [0, 0];
    return { item: best, variant, said: words, qty, color, cost, price, pct: cost ? round((price / cost - 1) * 100) : 0, others: [item, ...others].filter((o) => o !== best) };
  }) };
}
// «Ponle 60»: cambia la ganancia de todo, o solo la de lo nombrado, y vuelve a sacar el precio.
export function changeMargin(rows, { n, how, nth, what }) {
  const words = plain(what || '').split(' ').filter((w) => w.length > 3).map((w) => w.replace(/s$/, ''));
  const hit = (r, i) => (nth !== null ? i === (nth < 0 ? rows.length - 1 : nth) : !words.length || words.some((w) => plain(r.item.name).includes(w)));
  if (!rows.some((r, i) => r.cost && hit(r, i))) return null;
  return rows.map((r, i) => (r.cost && hit(r, i) ? priced(r, Math.max(0, how === 'mas' ? r.pct + n : how === 'menos' ? r.pct - n : n)) : r));
}
export const net = (rows) => (rows.length && rows.every((r) => r.qty && r.price) ? rows.reduce((t, r) => t + r.qty * r.price, 0) : 0);
// El nombre como se dice: sin gramajes ni mezclas, y sin siglas.
const spoken = (name) => name.replace(/\bM\/C\b/g, 'manga corta').replace(/\bM\/L\b/g, 'manga larga').replace(/,? \d+ ?g\b| \d+\/\d+(?: [ou] \d+\/\d+)?/g, '').replace(/, (?:hombre y mujer|manga corta o larga)$/, '').trim();
const told = (r) => [spoken(r.item?.name ?? r.name), r.variant, r.color].filter(Boolean).join(', ');
// Lo fundamental, para oírlo manejando: producto, color, costo, precio y ganancia.
export function tellRows(rows, max = 4) {
  const line = (r) => `${r.qty ? `${r.qty} ` : ''}${told(r)}: ${r.cost ? `te cuesta ${pesos(r.cost)}, se vende a ${pesos(r.price)}, ganancia ${r.pct} %` : 'no tengo su costo, agentes te va a preguntar el precio'}.`;
  const total = net(rows);
  return [...rows.slice(0, max).map(line), rows.length > max && `Y ${rows.length - max} más.`, total ? `Total ${pesos(total)} más IVA.` : rows.some((r) => r.cost) && 'Valores por unidad, sin IVA.'].filter(Boolean).join(' ');
}
// El total, solo si no falta ninguna cantidad ni ningún precio.
const totals = (rows) => { const n = net(rows); return n ? `\n\nTotal neto: ${pesos(n)}. IVA: ${pesos(round(n * (1 + IVA)) - n)}. Total con IVA: ${pesos(round(n * (1 + IVA)))}.` : ''; };
const PAGE_URL = 'https://rodrigo13silva-hub.github.io/Empresa/catalogos/';
// Lo mismo, completo, para quien la prepara: cada producto enlazado a su ficha y a su página del catálogo.
export function describeRows(rows, rest = []) {
  return [...rows.map((r) => [`${r.qty ? `${r.qty} × ` : ''}${r.item.name} (${r.item.ref})`, r.said && `Lo que dije: ${r.said}`, r.variant && `Variante: ${r.variant}`, !r.qty && 'Cantidad: falta, pregúntame.', r.color && `Color: ${r.color}`, `Ficha: ${r.item.detail}`, `Catálogo ${catalogName(r.item.cat)}, página ${r.item.page}: ${PAGE_URL}${r.item.cat}.pdf#page=${r.item.page}`,
    r.price ? `Precio de venta neto, sin IVA, por unidad: ${pesos(r.price)}. Interno, no va en la cotización: ganancia de ${r.pct} % sobre el costo.` : 'Precio de venta: falta, pregúntame.', r.others.length && `Parecidos, por si no hay stock: ${r.others.slice(0, 3).map((o) => `${o.name} (${o.ref})`).join('; ')}`].filter(Boolean).join('\n  ')),
    ...rest.map((x) => `${x} (no está en el catálogo con ese nombre: pregúntame cuál es)`)].map((x) => `- ${x}`).join('\n') + (rest.length ? '' : totals(rows));
}
const asked = async () => (await get('datos', 'cotizaciones'))?.pedidos ?? [];
const note = async (p) => {
  const before = await asked();
  const viejas = p.viejas ?? before.find((x) => x.id === p.id)?.viejas ?? [];
  await put('datos', { id: 'cotizaciones', ...(await get('datos', 'cotizaciones')), pedidos: [...before.filter((x) => x.id !== p.id), { ...p, viejas }].slice(-40) });
};
const RULES = '\n- Respeta los precios netos de arriba y suma el IVA de la venta como siempre. Si un costo cambió, mantén el porcentaje de ganancia y avísame. El costo y la ganancia no van en nada que vea el cliente.\n- Cuando esté lista, déjala como borrador en Gmail, dirigida solo al correo del cliente, con «Cotización» en el asunto, el PDF adjunto y el total con IVA escrito como «Total: $…» en el texto. Nexus me la lee, y sale solo si yo la acepto.';

const numberIn = (said) => { const w = plain(said).split(' '); for (let i = 0; i < w.length; i++) { const got = takeNumber(w, i); if (got?.n) return got.n; } return 0; };
export async function askForQuote(order, talk) {
  const e = await firmOf(order, talk, '¿Para qué empresa?');
  if (!e || talk.stopped()) return;
  talk.keep(e);
  const [all, money] = [await products(), await costs()];
  let what = order.what || await talk.ask(`¿Qué le cotizo a ${where(e)}?`);
  if (talk.stopped()) return;
  if (/^(?:nada|no se|despues|cancela)?$/.test(plain(what))) { await talk.say('Entonces la dejo para después.'); return; }
  const cat = talk.catalogSaid(what) || catalogFor(e);
  let { rows, rest } = quoteRows(what, all, cat, money);
  if (!rows.length && !rest.length) { await talk.say('No supe qué producto es. Dímelo de nuevo, por ejemplo: cotízale 20 pantalones cargo.'); return; }
  // Sin la cantidad, quien la prepara no puede hacerla: se pregunta aquí. Con muchos productos sería un interrogatorio.
  if (rows.length <= 3) for (const r of rows.filter((x) => !x.qty)) {
    r.qty = numberIn(await talk.ask(`¿Cuántas unidades de ${told(r)}?`));
    if (talk.stopped()) return;
  }
  const missing = [rows.some((r) => !r.qty) && 'la cantidad', !e.correo && 'el correo del cliente'].filter(Boolean).join(' y ');
  let lead = `Para ${where(e)}.${missing ? ` Falta ${missing}: agentes te lo va a preguntar.` : ''}`;
  for (let turns = 0; ; turns++) {
    const said = await talk.ask([lead, tellRows(rows), rest.length && `No está en el catálogo: ${rest.join('; ')}. Va anotado igual.`, turns ? '¿La pido?' : `¿La pido así, o cambias la ganancia?`].filter(Boolean).join(' '));
    if (talk.stopped()) return;
    const margin = marginSaid(said);
    if (margin && turns < 8) {
      const next = changeMargin(rows, margin);
      lead = next ? '' : 'No tengo el costo de eso, así que no puedo cambiar su ganancia.';
      rows = next ?? rows;
      continue;
    }
    if (agrees(said)) break;
    choose(e, describeRows(rows, rest));
    await talk.say('No la pedí. La dejo escrita en Clientes, por si la quieres después.');
    return;
  }
  const what2 = describeRows(rows, rest);
  const box = await mailbox();
  const text = requestText([e], `\n${what2}`).replace('- Muéstrame cada cotización con su correo y espera mi aprobación. No envíes nada antes.', `- No envíes nada al cliente.${RULES}`);
  const keep = () => note({ id: e.id, nombre: e.nombre, correo: e.correo ?? '', comuna: e.comuna ?? '', at: Date.now(), rows: rows.map((r) => ({ name: r.item.name, ref: r.item.ref, variant: r.variant ?? '', qty: r.qty, color: r.color, pct: r.pct, price: r.price })), neto: rest.length ? 0 : net(rows) });
  const fail = box ? await mailRequest(box, `cotización para ${e.nombre}`, text) : 'permiso';
  if (talk.stopped() && fail) return;
  if (!fail) { await setMarks([e.id], { s: 'pedida', at: Date.now() }); await keep(); await talk.say(`Listo, salió el pedido de cotización para ${e.nombre}. No sé cuándo lo tomará agentes. Si llega, te la leo, y sale solo si la aceptas.`); return; }
  if (WHY[fail]) { await talk.say(WHY[fail]); return; }
  choose(e, what2);
  await talk.offer('Toca para copiar', `Dejé lista la solicitud para ${e.nombre}`, async () => { await keep(); if (!await sendRequest([e], `\n${what2}`)) location.hash = 'prospectos/pedir'; }, { sure: false, more: 'Tócala para copiarla y pégala en agentes. Para que la pida yo sin tocar nada, actualiza el lector en Correos.' });
}

// --- La cotización lista ---
const totalOf = (text) => { const all = [...String(text).matchAll(/total[^\n$]{0,40}\$\s*([\d.]+)/gi)]; return Number((all.at(-1)?.[1] ?? '').replace(/\./g, '')) || 0; };
export async function waitingQuotes(box) {
  const drafts = await quoteDrafts(box);
  if (!drafts) return null;
  const mine = await asked();
  // Una que se mandó a corregir ya no vale: no se vuelve a leer ni a ofrecer, aunque siga en Borradores.
  const old = mine.flatMap((p) => p.viejas ?? []);
  return drafts.filter((d) => !old.includes(d.borrador)).map((d) => {
    const p = mine.findLast((x) => (d.correo && x.correo ? x.correo === d.correo : !!x.nombre && plain(`${d.asunto} ${d.para} ${d.texto}`).includes(plain(x.nombre))) && d.fecha >= x.at);
    const named = d.asunto.split(/\s[-–·|]\s|\bpara\b/i).at(-1).replace(/^cotizaci[oó]n\s*(?:rys)?\s*/i, '').trim();
    const to = String(d.para).replace(/<.*|["']/g, '').trim(); // «Viña Uno <ana@uno.cl>»
    return { ...d, pedido: p, nombre: p?.nombre || (/@/.test(to) ? '' : to) || (/\bCOT-\d|ropa corporativa/i.test(named) ? '' : named) || d.correo || 'un cliente', total: totalOf(d.texto) };
  });
}
export function tellQuote(q) {
  const { pedido: p } = q;
  const pcts = [...new Set((p?.rows ?? []).filter((r) => r.pct).map((r) => r.pct))];
  const due = p?.neto ? round(p.neto * (1 + IVA)) : 0;
  return [`Cotización para ${q.nombre}.`, p && `Pediste ${p.rows.slice(0, 4).map((r) => [r.qty || '', told(r)].filter(Boolean).join(' ')).join('; ')}${p.rows.length > 4 ? `; y ${p.rows.length - 4} más` : ''}.`,
    q.total ? `Total ${pesos(q.total)}.` : 'El correo no dice el total.', pcts.length && `Ganancia pedida: ${pcts.length === 1 ? `${pcts[0]} %` : `entre ${Math.min(...pcts)} y ${Math.max(...pcts)} %`}.`,
    due && q.total && Math.abs(due - q.total) > due * 0.01 && `Ojo: con los precios que me diste daban ${pesos(due)} con IVA.`, !q.adjuntos?.length && 'No trae archivo adjunto.'].filter(Boolean).join(' ');
}
const openQuote = (box, q) => openUrl(gmailUrl(box, q.hilo ?? q.mensaje));
const doneWith = (q, fail) => (fail === 'cambio' ? 'Alguien cambió esa cotización después de que te la leí, así que no la envié. Pídeme que te la lea de nuevo.' : fail === 'falta' ? 'Esa cotización ya no está en Borradores.' : fail === 'permiso' ? 'Me falta el permiso para enviar. Actualiza el lector en Correos.' : WHY[fail] || 'No se pudo enviar.');

// name: solo la de esa empresa. Devuelve false si no hay ninguna y vale la pena pedirla.
export async function reviewQuotes(order, talk, some = null) {
  const box = await mailbox();
  if (!box) { await talk.say('Para eso tengo que ver tu Gmail. Conéctalo en Correos.'); return true; }
  talk.show('Un momento', 'Reviso las cotizaciones');
  let all;
  try { all = some ?? await waitingQuotes(box); } catch (err) { await talk.say(err.message); return true; }
  if (talk.stopped()) return true;
  if (!all) { await talk.say('El lector de tu Gmail es anterior y no ve las cotizaciones. Actualízalo en Correos.'); return true; }
  const wanted = plain(order.name ?? '').split(' ').filter((w) => w.length > 2);
  if (wanted.length) all = all.filter((q) => wanted.every((w) => plain(`${q.nombre} ${q.asunto} ${q.correo}`).includes(w)));
  if (!all.length) {
    if (order.send && order.name) return false;
    const pending = (await asked()).filter((p) => !p.done && Date.now() - p.at < 30 * 86400000);
    await talk.say(pending.length ? `Todavía no hay cotizaciones listas. Pediste ${pending.length === 1 ? `la de ${pending[0].nombre}` : `${pending.length}`}.` : 'No hay cotizaciones esperando.');
    return true;
  }
  for (const [i, q] of all.entries()) {
    const more = all.length - i - 1;
    let question = `${i ? 'La que sigue. ' : all.length > 1 ? `Hay ${all.length} listas. ` : ''}${tellQuote(q)} ${q.correo ? `Va a ${q.correo.replace('@', ' arroba ')}. ¿La envío, o la dejo para después?` : 'No tiene correo de destino.'}`;
    if (!q.correo) { await talk.say(question); continue; }
    for (let turns = 0; ; turns++) {
      const said = await talk.ask(question);
      if (talk.stopped()) return true;
      const margin = marginSaid(said);
      if (margin && q.pedido && turns < 5) { await reprice(q, margin, box, talk); break; }
      if (agrees(said) && !/\b(?:abr|muestr)/.test(plain(said))) {
        talk.show('Enviando', `Cotización para ${q.nombre}`);
        const fail = await acceptQuote(box, q);
        if (!fail && q.pedido) await note({ ...q.pedido, done: Date.now() });
        await talk.say(fail ? doneWith(q, fail) : `Listo, le envié la cotización a ${q.nombre}.`);
        break;
      }
      if (/\b(?:abre|abrir|abrela|muestra|muestrala|ver|verla)\b/.test(plain(said))) { await talk.offer('Toca para abrir la cotización', `Te abro la de ${q.nombre}`, () => openQuote(box, q)); return true; }
      if (/^(?:repit|otra vez|de nuevo|que dijiste|lee)/.test(plain(said)) && turns < 3) { question = `${tellQuote(q)} ¿La envío, o la dejo para después?`; continue; }
      await talk.say(`La dejo para después. ${more ? '' : 'Quedó en Correos, para que la abras cuando estés detenido.'}`.trim());
      if (/\b(?:para|basta|termina|ninguna|todas)\b/.test(plain(said)) && !/para despues/.test(plain(said))) return true;
      break;
    }
    if (talk.stopped()) return true;
  }
  return true;
}
// Otra ganancia en una cotización ya hecha: hay que rehacerla, así que se le pide a quien la preparó.
async function reprice(q, margin, box, talk) {
  const money = await costs();
  const rows = q.pedido.rows.map((r) => ({ item: { name: r.name, ref: r.ref }, variant: r.variant, qty: r.qty, color: r.color, pct: r.pct, price: r.price, cost: valueOf(r.name, r.variant ?? '', money).value?.[0] ?? 0 }));
  const next = changeMargin(rows, margin);
  if (!next) { await talk.say('No tengo aquí el costo de eso, así que no puedo recalcularla.'); return; }
  if (!agrees(await talk.ask(`Quedaría así. ${tellRows(next)} ¿Pido que la corrijan?`))) { if (!talk.stopped()) await talk.say('La dejo como estaba.'); return; }
  const text = [`Corrige la cotización para ${q.nombre}, la que está en Borradores con el asunto «${q.asunto}».`, '', `Cliente: ${[q.nombre, q.pedido.comuna].filter(Boolean).join(', ')}`, `Correo: ${q.correo}`, '', 'Precios de venta nuevos, netos, sin IVA, por unidad:', ...next.map((r) => `- ${r.qty ? `${r.qty} × ` : ''}${r.item.name} (${r.item.ref})${r.variant ? `, ${r.variant}` : ''}${r.color ? `, ${r.color}` : ''}: ${pesos(r.price)}. Interno: ganancia de ${r.pct} % sobre el costo.`), q.pedido.neto ? totals(next).trim() : '', '', 'Reemplaza el borrador, para que no queden dos.', `No envíes nada al cliente.${RULES}`].join('\n');
  const fail = await mailRequest(box, `corregir la cotización para ${q.nombre}`, text);
  if (!fail) await note({ ...q.pedido, viejas: [...(q.pedido.viejas ?? []), q.borrador], at: Date.now(), neto: q.pedido.neto ? net(next) : 0, rows: next.map((r) => ({ name: r.item.name, ref: r.item.ref, variant: r.variant ?? '', qty: r.qty, color: r.color, pct: r.pct, price: r.price })) });
  await talk.say(fail ? doneWith(q, fail) : 'Listo, salió el pedido de corrección. Todavía no está corregida.');
}
// Las que llegaron desde el último aviso. Se marcan al decirlas.
export async function newQuotes(box) {
  const pending = (await asked()).filter((p) => !p.done);
  if (!pending.length) return [];
  const told = JSON.parse(localStorage.getItem('cotizaciones-dichas') ?? '[]');
  return ((await waitingQuotes(box)) ?? []).filter((q) => q.pedido && !q.pedido.done && !told.includes(q.mensaje));
}
export const quotesTold = (some) => localStorage.setItem('cotizaciones-dichas', JSON.stringify([...JSON.parse(localStorage.getItem('cotizaciones-dichas') ?? '[]'), ...some.map((q) => q.mensaje)].slice(-60)));

// El acceso directo, en Correos: cada cotización que espera, para abrirla, revisarla y enviarla.
export async function quotesSection(box, signal) {
  const all = await waitingQuotes(box);
  if (!all?.length || signal.aborted) return '';
  const row = (q) => {
    const li = h('li', { class: 'firm' });
    const send = h('button', { class: 'btn', onclick: async () => {
      if (!send.dataset.sure) { send.dataset.sure = '1'; send.textContent = `Sí, enviar a ${q.correo}`; return; }
      send.disabled = true;
      const fail = await acceptQuote(box, q);
      if (fail) { toast(doneWith(q, fail)); return; }
      if (q.pedido) await note({ ...q.pedido, done: Date.now() });
      li.replaceChildren(h('strong', {}, q.nombre), h('p', { class: 'ok' }, 'Cotización enviada.'));
    } }, 'Aceptar y enviar');
    li.append(h('strong', {}, q.nombre), h('small', {}, [q.total ? `Total ${pesos(q.total)}` : 'Sin total en el correo', q.adjuntos?.join(', ') || 'Sin archivo adjunto'].join(' · ')),
      h('details', {}, h('summary', {}, 'Ver el correo'), h('p', { class: 'letter' }, q.texto)),
      h('div', { class: 'actions' }, q.correo && send, h('a', { class: 'btn quiet', target: '_blank', rel: 'noopener', href: gmailUrl(box, q.hilo ?? q.mensaje) }, 'Abrir en Gmail')));
    return li;
  };
  return h('section', {}, h('h2', {}, 'Cotizaciones por aceptar'), h('ul', { class: 'rows' }, all.map(row)));
}
