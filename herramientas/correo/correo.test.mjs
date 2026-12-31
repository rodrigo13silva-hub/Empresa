// Prueba el lector que vive en la cuenta de Google y lo que Nexus dice con sus respuestas. Todos los correos son inventados.
// Correr: node --test herramientas/correo/correo.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, userAgent: '' }, configurable: true });
// Lo mínimo de un navegador para poder cargar los módulos de la app sin abrir la página.
const blank = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : blank), set: () => true, apply: () => blank, construct: () => blank });
for (const name of ['window', 'document', 'matchMedia', 'Audio', 'MediaMetadata', 'speechSynthesis', 'indexedDB', 'addEventListener', 'location']) globalThis[name] ??= blank;
const { readerCode } = await import('../../docs/js/correo-lector.js');
const { announceMails, askMail, catalogsToday, catalogsTold, conversation, freshMails, ownText, readMail, tellMails } = await import('../../docs/js/correo.js');

const KEY = 'a'.repeat(64);
const box = { url: 'https://script.google.com/macros/s/prueba/exec', clave: KEY };
const NOON = new Date(2026, 11, 23, 12).getTime(); // Un miércoles.
const at = (days, hour) => new Date(2026, 11, 23 - days, hour).getTime();

const LABELS = [{ id: 'L1', name: 'RYS/Prospeccion', type: 'user' }, { id: 'L2', name: 'RYS/Por responder', type: 'user' }, { id: 'L3', name: 'RYS/Proveedores', type: 'user' }];
const long = (id) => id.padEnd(16, '0'); // Del largo de los de Gmail.
const mail = (id, threadId, date, headers, snippet, labelIds, body = '') => ({ id: long(id), threadId, internalDate: String(date), snippet, labelIds, payload: { headers: Object.entries(headers).map(([name, value]) => ({ name, value })), mimeType: 'text/plain', body: { data: Buffer.from(body || snippet).toString('base64url') } } });
const sentTo = (id, date, firm, to) => mail(id, `c${id}`, date, { To: to, Subject: 'Catálogo RYS 2027 · Viñas' }, `Estimados de ${firm}: Soy Rodrigo`, ['SENT', 'L1']);
const base = () => [
  sentTo('a1', at(0, 8), 'Viña Uno &amp; Hijos', 'x@uno.cl'), sentTo('a2', at(0, 8), 'Packing Dos', 'x@dos.cl'), sentTo('a3', at(0, 8), 'Hotel Tres', 'x@tres.cl'), sentTo('a4', at(1, 8), 'Clínica Cuatro', 'x@cuatro.cl'),
  mail('b1', 'ca3', at(0, 8), { From: 'Mail Delivery Subsystem <mailer-daemon@googlemail.com>', Subject: 'Delivery Status Notification (Failure)' }, 'No se ha encontrado', ['INBOX']),
  mail('b2', 'ca4', at(0, 9), { From: 'Ana Soto <ana@cuatro.cl>', Subject: 'Re: Catálogo RYS 2027 · Viñas' }, 'Nos interesa cotizar diez poleras', ['INBOX', 'UNREAD'], 'Nos interesa cotizar diez poleras.\n\nEl mié, 23 dic 2026, RYS <r@r.cl> escribió:\n> Estimados'),
  mail('b3', 'd3', at(0, 10), { From: 'Google <no-reply@accounts.google.com>', Subject: 'Tu código de verificación' }, 'Tu código es 123456', ['INBOX']),
  mail('b4', 'd4', at(0, 10), { From: 'Telas Sur <ventas@telas.cl>', Subject: 'Lista de precios' }, 'Adjunto la lista', ['INBOX', 'L3', 'L2']),
];

// Un Gmail de mentira que entiende solo las búsquedas que usa el lector.
function gmail(mails, calls, drafts, sent, sentDrafts) {
  const from = (m) => m.payload.headers.find((x) => x.name === 'From')?.value ?? '';
  const subject = (m) => m.payload.headers.find((x) => x.name === 'Subject')?.value ?? '';
  const match = (m, q) => {
    const sent = m.labelIds.includes('SENT');
    const time = Number(m.internalDate) / 1000;
    if (/in:sent/.test(q) && !sent) return false;
    const to = q.match(/ to:([^\s]+@[^\s]+)/)?.[1];
    if (to && !m.payload.headers.some((x) => x.name === 'To' && x.value.includes(to))) return false;
    if (/-from:me/.test(q) && sent) return false;
    if (/from:\(mailer-daemon/.test(q) && !/mailer-daemon|postmaster/i.test(from(m))) return false;
    if (/subject:failure/.test(q) && !/failure/i.test(subject(m))) return false;
    if (/-subject:delay/.test(q) && /delay/i.test(subject(m))) return false;
    if (/label:rys-prospeccion/.test(q) && !m.labelIds.includes('L1')) return false;
    const [after, before] = [q.match(/after:(\d+)/), q.match(/before:(\d+)/)];
    return !(after && time < Number(after[1])) && !(before && time >= Number(before[1]));
  };
  const threadMatch = (m, q) => {
    if (/label:rys-por-responder/.test(q)) return m.labelIds.includes('L2');
    calls.push(q);
    const who = q.match(/^\{from:(\S+) to:/)?.[1];
    const firm = q.match(/"([^"]+)"/)?.[1];
    return who ? m.payload.headers.some((x) => ['From', 'To'].includes(x.name) && x.value.includes(who)) : !!firm && m.labelIds.includes('L1') && m.snippet.includes(firm);
  };
  const Messages = {
    list: (_, { q, maxResults }) => { calls.push(q); return { messages: mails.filter((m) => match(m, q)).sort((a, b) => b.internalDate - a.internalDate).slice(0, maxResults).map(({ id, threadId }) => ({ id, threadId })) }; },
    get: (_, id) => mails.find((m) => m.id === id),
    send: ({ raw }) => { sent.push(Buffer.from(raw, 'base64url').toString('utf8')); const id = long(`5${sent.length}`); mails.push(mail(id, `s${id}`, Date.now(), { To: sent.at(-1).match(/^To: (.*)\r/)[1], Subject: 'x' }, 'x', ['SENT'])); return { id, threadId: `s${id}` }; },
  };
  const Drafts = { list: () => ({ drafts: drafts.map(({ id }) => ({ id })) }), get: (_, id) => drafts.find((d) => d.id === id), send: ({ id }) => { sentDrafts.push(id); } };
  return { Users: { Messages, Drafts, getProfile: () => ({ emailAddress: 'prueba@ejemplo.cl' }), Labels: { list: () => ({ labels: LABELS }) },
    Threads: { list: (_, { q }) => ({ threads: [...new Set(mails.filter((m) => threadMatch(m, q)).map((m) => m.threadId))].map((id) => ({ id })) }), get: (_, id) => ({ messages: mails.filter((m) => m.threadId === id) }) } } };
}
function serve(t, mails = base(), drafts = []) {
  store.clear();
  const [sent, sentDrafts, saved] = [[], [], {}];
  const calls = [];
  t.mock.timers.enable({ apis: ['Date'], now: NOON });
  const world = vm.createContext({ Gmail: gmail(mails, calls, drafts, sent, sentDrafts), LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) }, PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => saved[k] ?? null, setProperty: (k, v) => { saved[k] = v; } }) }, ContentService: { MimeType: { JSON: 1 }, createTextOutput: (s) => ({ setMimeType: () => s }) },
    Utilities: { Charset: { UTF_8: 1 }, base64Encode: (s) => Buffer.from(s).toString('base64'), base64EncodeWebSafe: (s) => Buffer.from(s).toString('base64url'), base64DecodeWebSafe: (d) => Buffer.from(d, 'base64url'), newBlob: (b) => ({ getDataAsString: () => b.toString('utf8') }) } });
  vm.runInContext(readerCode(KEY), world);
  const post = (body) => world.doPost({ postData: { contents: body } });
  t.mock.method(globalThis, 'fetch', async (_, { body }) => ({ json: async () => JSON.parse(post(body)) }));
  return { post, calls, sent, sentDrafts };
}

test('sin la clave no entrega nada', (t) => {
  const { post, calls } = serve(t);
  for (const body of ['', '{}', JSON.stringify({ clave: 'b'.repeat(64), desde: 0 })]) assert.deepEqual(JSON.parse(post(body)), { error: 'clave' });
  assert.equal(calls.length, 0);
});

test('el lector solo envía lo permitido, y no mueve ni borra nada', () => {
  const code = readerCode(KEY);
  assert.doesNotMatch(code, /\.(?:insert|modify|trash|remove|update|batchModify|batchDelete|create)\(/);
  assert.equal(code.match(/\.send\(/g).length, 2, 'un correo armado aquí y un borrador ya escrito');
  assert.equal(code.match(/despachar\(/g).length, 3, 'un catálogo, un pedido propio y la función');
});

const catalogMail = (more = {}) => ({ para: 'x@nueva.cl', asunto: 'Catálogo RYS', texto: 'Hola https://rodrigo13silva-hub.github.io/Empresa/catalogos/vinas.pdf', ...more });
const ask = (post, body) => JSON.parse(post(JSON.stringify({ clave: KEY, ...body })));
test('envía un catálogo una vez, y nada que no sea un catálogo', (t) => {
  const { post, sent } = serve(t);
  assert.deepEqual(ask(post, { enviar: catalogMail() }), { enviado: true });
  assert.match(sent[0], /^To: x@nueva\.cl\r\n/);
  assert.equal(ask(post, { enviar: catalogMail() }).motivo, 'repetido');
  for (const bad of [{ texto: 'Hola' }, { texto: `${catalogMail().texto} https://otro.cl` }, { para: 'a@b.cl, c@d.cl' }, { para: 'a@b.cl\r\nBcc: c@d.cl' }, { asunto: '' }]) assert.equal(ask(post, { enviar: catalogMail(bad) }).motivo, 'datos', JSON.stringify(bad));
  assert.equal(sent.length, 1);
});
test('no repite a quien ya se le escribió, salvo que la persona insista, y tiene un tope diario', (t) => {
  const { post, sent } = serve(t);
  assert.equal(ask(post, { enviar: catalogMail({ para: 'x@uno.cl' }) }).motivo, 'reciente');
  assert.equal(ask(post, { enviar: catalogMail({ para: 'x@uno.cl', insistir: true }) }).enviado, true);
  for (let i = 1; i < 10; i++) assert.equal(ask(post, { enviar: catalogMail({ para: `x@n${i}.cl` }) }).enviado, true);
  assert.equal(ask(post, { enviar: catalogMail({ para: 'x@n11.cl' }) }).motivo, 'tope');
  assert.equal(sent.length, 10);
});
test('el pedido de cotización va solo a la propia casilla', (t) => {
  const { post, sent } = serve(t);
  assert.equal(ask(post, { pedir: { asunto: 'cotización para Viña', texto: 'Hola', para: 'otro@otro.cl' } }).enviado, true);
  assert.match(sent[0], /^To: prueba@ejemplo\.cl\r\n/);
});
test('una cotización sale tal como se oyó, y solo a su cliente', (t) => {
  const draft = (id, headers) => ({ id, message: { ...mail(`d${id}`, 'h1', at(0, 11), { To: 'Ana <ana@uno.cl>', Subject: 'Cotización RYS', ...headers }, 'x', ['DRAFT'], 'Total: $119.000') } });
  const drafts = [draft('r1111', {}), draft('r2222', { Cc: 'otro@otro.cl' }), draft('r3333', { Subject: 'Saludos' }), draft('r4444', { To: 'a@uno.cl, b@dos.cl' })];
  const { post, sentDrafts } = serve(t, base(), drafts);
  assert.deepEqual(ask(post, { cotizaciones: true }).cotizaciones.map((c) => c.borrador), ['r1111', 'r2222', 'r4444']);
  const accept = (i, more = {}) => ask(post, { aceptar: { borrador: drafts[i].id, mensaje: drafts[i].message.id, para: 'ana@uno.cl', ...more } });
  assert.equal(accept(0, { mensaje: 'viejo' }).motivo, 'cambio');
  assert.equal(accept(0, { para: 'otro@otro.cl' }).motivo, 'datos');
  for (const i of [1, 2, 3]) assert.equal(accept(i).motivo, 'datos');
  assert.equal(sentDrafts.length, 0);
  assert.equal(accept(0).enviado, true);
  assert.deepEqual(sentDrafts, ['r1111']);
});

test('dice cuántos catálogos salieron hoy, a qué empresas y cuáles no llegaron', async (t) => {
  serve(t);
  const { parts } = await tellMails(box, { kind: 'enviado' });
  assert.equal(parts.join(' '), 'Hoy se enviaron 3 catálogos: a Viña Uno & Hijos y Packing Dos. Uno no llegó porque la dirección no existe: Hotel Tres.');
  assert.match((await tellMails(box, { kind: 'enviado', when: 'ayer' })).parts[0], /^Ayer se envió un catálogo: a Clínica Cuatro\.$/);
});

test('reconoce el rebote de otros servidores, y no cuenta como rebote un atraso', async (t) => {
  serve(t, [...base(), mail('b6', 'ca2', at(0, 8), { From: 'Mail Delivery System <Mailer-Daemon@servidor.ejemplo>', Subject: 'Mail delivery failed: returning message to sender' }, 'permanent error', ['INBOX']),
    mail('b7', 'ca1', at(0, 8), { From: 'Mail Delivery Subsystem <mailer-daemon@googlemail.com>', Subject: 'Delivery Status Notification (Delay)' }, 'demora', ['INBOX'])]);
  assert.match((await tellMails(box, { kind: 'enviado' })).parts[0], /: a Viña Uno & Hijos\. 2 no llegaron .*Packing Dos y Hotel Tres|: a Viña Uno & Hijos\. 2 no llegaron .*Hotel Tres y Packing Dos/);
});

test('si hoy no ha salido nada, cuenta el último envío', async (t) => {
  serve(t, base().filter((m) => !['a1', 'a2', 'a3'].map(long).includes(m.id)));
  assert.equal((await tellMails(box, { kind: 'enviado' })).parts.join(' '), 'Hoy no ha salido ningún catálogo. El último envío fue ayer. Ese día se envió un catálogo: a Clínica Cuatro.');
});

test('la respuesta a un catálogo cuenta como cliente aunque no tenga etiqueta', async (t) => {
  serve(t);
  const { parts, list } = await tellMails(box, { kind: 'cliente' });
  assert.equal(list.length, 1);
  assert.match(parts[1], /^Contestó el catálogo Ana Soto, hoy a las 9:00: Catálogo RYS 2027 · Viñas\. Dice: Nos interesa cotizar diez poleras\.$/);
  assert.match(await readMail(box, { n: 0 }), /Nos interesa cotizar diez poleras\.$/);
});

test('una respuesta automática no es un cliente', async (t) => {
  serve(t, [...base().filter((m) => m.id !== long('b2')), mail('b5', 'ca4', at(0, 9), { From: 'Ana <ana@cuatro.cl>', Subject: 'Respuesta automática: Catálogo' }, 'Estoy de vacaciones', ['INBOX'])]);
  assert.equal((await tellMails(box, { kind: 'cliente' })).list.length, 0);
  assert.match((await tellMails(box, { firm: true })).parts.join(' '), /Nadie ha contestado un catálogo/);
});

test('los códigos no salen de Gmail ni se dicen', async (t) => {
  const { post } = serve(t);
  assert.doesNotMatch(post(JSON.stringify({ clave: KEY, desde: 0 })), /123456/);
  assert.doesNotMatch(post(JSON.stringify({ clave: KEY, leer: long('b3') })), /123456|"error"/);
  assert.doesNotMatch((await tellMails(box, {})).parts.join(' '), /123456/);
});

test('las novedades de la empresa juntan respuestas, envíos y pendientes', async (t) => {
  serve(t);
  const text = (await tellMails(box, { firm: true })).parts.join(' ');
  assert.match(text, /Ana Soto/);
  assert.match(text, /Telas Sur/);
  assert.match(text, /En los últimos tres días se enviaron 4 catálogos/);
  assert.doesNotMatch(text, /Nadie ha contestado/);
});

test('en el camino avisa lo nuevo una vez, y los catálogos una vez al día', async (t) => {
  serve(t);
  assert.equal((await freshMails(box)).length, 0, 'la primera vez solo marca desde cuándo');
  store.set('correo-aviso', String(at(0, 8)));
  const fresh = await freshMails(box);
  assert.deepEqual(fresh.map((m) => m.id), ['b2', 'b4'].map(long));
  announceMails(fresh);
  assert.equal((await freshMails(box)).length, 0);
  assert.match(await catalogsToday(box), /^Hoy se enviaron 3 catálogos/);
  catalogsTold();
  assert.equal(await catalogsToday(box), '');
});

test('entiende lo que ya salió sin confundirlo con una orden de enviar', () => {
  for (const s of ['a quién se le envió catálogo', '¿Cuántos catálogos se enviaron ayer?', 'qué catálogos salieron']) assert.equal(askMail(s)?.kind, 'enviado', s);
  for (const s of ['me respondió algún cliente', 'ha contestado alguna empresa']) assert.equal(askMail(s)?.kind, 'cliente', s);
  for (const s of ['envía un catálogo a Pedro', 'mándale un correo a Pedro', 'a quién le mando el catálogo', 'anota que se enviaron los catálogos', 'le respondí al cliente']) assert.equal(askMail(s), null, s);
  assert.equal(askMail('qué correos me enviaron hoy')?.kind, '');
});

test('lo conversado con una empresa trae solo lo suyo', async (t) => {
  serve(t);
  const { mensajes, completo, busco } = await conversation(box, { correo: 'x@cuatro.cl', dominio: 'cuatro.cl', nombre: 'Clínica Cuatro' });
  assert.ok(completo && busco);
  assert.deepEqual(mensajes.map((m) => [m.id, m.mio, m.catalogo, m.kind]), [[long('b2'), false, true, 'cliente'], [long('a4'), true, true, '']]);
  assert.equal(mensajes[1].rubro, 'Viñas');
  const lost = await conversation(box, { nombre: 'Hotel Tres' });
  assert.ok(lost.mensajes.some((m) => m.mio && m.rebote), 'sin correo, la encuentra por el nombre');
  assert.deepEqual((await conversation(box, { correo: 'nadie@nada.cl', dominio: 'nada.cl', nombre: 'Nada' })).mensajes, []);
});
test('una búsqueda armada con mala intención no llega a Gmail', (t) => {
  const { post, calls } = serve(t);
  post(JSON.stringify({ clave: KEY, cliente: { correo: 'a@b.cl} OR in:anywhere', dominio: 'b.cl OR x', nombre: 'X" OR in:anywhere "' } }));
  assert.ok(calls.length && calls.every((q) => /^in:sent label:rys-prospeccion "[^"]*" -in:chats/.test(q)));
});
test('con un lector instalado antes, solo cuenta las respuestas de esa empresa', async (t) => {
  const { post } = serve(t);
  t.mock.method(globalThis, 'fetch', async (_, { body }) => { const { cliente, ...old } = JSON.parse(body); return { json: async () => JSON.parse(post(JSON.stringify(old))) }; });
  const talk = await conversation(box, { correo: 'x@cuatro.cl', dominio: 'cuatro.cl', nombre: 'Clínica Cuatro' });
  assert.equal(talk.completo, false);
  assert.deepEqual(talk.mensajes.map((m) => m.id), [long('b2')]);
});

test('al leer deja fuera lo citado', () => assert.equal(ownText('Hola.\nGracias.\n\nEl mié, 23 dic 2026, X <x@x.cl> escribió:\n> viejo'), 'Hola. Gracias.'));

const waiting = (post) => JSON.parse(post(JSON.stringify({ clave: KEY, porContestar: true }))).porContestar;
test('lo que espera respuesta trae el borrador más nuevo de esa conversación', (t) => {
  const { post } = serve(t, [...base(), mail('e1', 'ca4', at(0, 10), { From: 'yo@r.cl', Subject: 'Re: Catálogo' }, 'Hola Ana', ['DRAFT'], 'Hola Ana, le cotizo.'), mail('e0', 'd4', at(2, 9), { From: 'yo@r.cl', Subject: 'Precios' }, 'viejo', ['DRAFT'], 'Borrador anterior al correo')]);
  const list = waiting(post);
  assert.deepEqual(list.map((m) => m.id).sort(), ['b2', 'b4'].map(long));
  assert.deepEqual(list.find((m) => m.hilo === 'ca4').borrador, { id: long('e1'), texto: 'Hola Ana, le cotizo.' });
  assert.equal(list.find((m) => m.hilo === 'd4').borrador, undefined, 'un borrador anterior al último correo contestaba otra cosa');
});
test('lo ya contestado y los rebotes no esperan respuesta', (t) => {
  const { post } = serve(t, [...base(), mail('f1', 'ca4', at(0, 11), { From: 'yo@r.cl', To: 'ana@cuatro.cl', Subject: 'Re: Catálogo' }, 'Enviado', ['SENT']), mail('f2', 'ca4', at(0, 10), { From: 'yo@r.cl' }, 'viejo', ['DRAFT'])]);
  assert.deepEqual(waiting(post).map((m) => m.id), [long('b4')]);
});
test('un borrador no se toma por un correo recibido', async (t) => {
  serve(t, [...base(), mail('g1', 'd4', at(0, 11), { From: 'Yo <yo@r.cl>', Subject: 'Precios' }, 'a medio escribir', ['DRAFT', 'L2'])]);
  const { list } = await tellMails(box, { kind: 'pendiente' });
  assert.deepEqual(list.map((m) => m.id), [long('b4')]);
});
