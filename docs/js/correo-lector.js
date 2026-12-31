// El programa que la persona copia una vez en script.google.com, dentro de su propia cuenta de Google.
// Lee su Gmail y se lo entrega solo a quien tenga la clave. Envía solo tres cosas, y cada una después de que la persona la confirma: un catálogo de RYS, una cotización que ya está en Borradores, y un pedido a su propia casilla. No mueve ni borra.
// Usa el estilo antiguo de JavaScript a propósito: es más parejo en el editor de Google.
export const MANIFEST = JSON.stringify({
  timeZone: 'America/Santiago',
  dependencies: { enabledAdvancedServices: [{ userSymbol: 'Gmail', version: 'v1', serviceId: 'gmail' }] },
  oauthScopes: ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.compose'],
  webapp: { executeAs: 'USER_DEPLOYING', access: 'ANYONE_ANONYMOUS' },
  exceptionLogging: 'STACKDRIVER',
  runtimeVersion: 'V8',
}, null, 2);

export const readerCode = (key) => `// Lector de correos de Nexus. Lee, y envía solo los catálogos y cotizaciones que tú confirmas. No mueve ni borra nada.
// La clave es tuya. No compartas este código con nadie.
var CLAVE = '${key}';
${String.raw`
function doPost(e) {
  var p = {};
  try { p = JSON.parse(e.postData.contents); } catch (x) {}
  if (p.clave !== CLAVE) return responder({ error: 'clave' });
  try { return responder(p.enviar ? enviar(p.enviar) : p.pedir ? pedir(p.pedir) : p.cotizaciones ? cotizaciones() : p.aceptar ? aceptar(p.aceptar) : p.leer ? leer(String(p.leer)) : p.cliente ? conversado(p.cliente) : p.porContestar ? porContestar() : revisar(p)); } catch (x) { return responder({ error: 'gmail' }); }
}
function responder(d) { return ContentService.createTextOutput(JSON.stringify(d)).setMimeType(ContentService.MimeType.JSON); }

// Un catálogo para una empresa. Aunque se lo pidan mal, no manda otra cosa: exige el enlace del catálogo, no repite antes de dos meses y tiene un tope diario.
var CATALOGO = /https:\/\/rodrigo13silva-hub\.github\.io\/Empresa\/catalogos\/[a-z-]+\.pdf/;
var TOPE = 10;
function enviar(c) {
  var no = function (motivo) { return { enviado: false, motivo: motivo }; };
  var para = String(c.para || '');
  var asunto = String(c.asunto || '').replace(/[\r\n]+/g, ' ').slice(0, 150);
  var texto = String(c.texto || '').slice(0, 4000);
  if (!/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(para) || !asunto || !CATALOGO.test(texto) || /https?:/i.test(texto.replace(CATALOGO, ''))) return no('datos');
  var turno = LockService.getScriptLock();
  if (!turno.tryLock(15000)) return no('ocupado');
  try {
    var hoy = new Date().toDateString();
    var antes = propios();
    if (antes.filter(function (x) { return new Date(x.f).toDateString() === hoy; }).length >= TOPE) return no('tope');
    var ultimo = antes.filter(function (x) { return x.p === para.toLowerCase(); }).pop();
    if (ultimo && Date.now() - ultimo.f < 600000) return no('repetido');
    if (!c.insistir && (Gmail.Users.Messages.list('me', { q: 'in:sent to:' + para + ' newer_than:60d', maxResults: 1 }).messages || []).length) return no('reciente');
    var m;
    try { m = despachar(para, asunto, texto); } catch (x) { return no(causa(x)); }
    antes.push({ i: m.id, h: m.threadId, f: Date.now(), p: para.toLowerCase() });
    PropertiesService.getScriptProperties().setProperty('enviados', JSON.stringify(antes.slice(-80)));
    return { enviado: true };
  } finally { turno.releaseLock(); }
}
function despachar(para, asunto, texto) {
  var base64 = function (t) { return Utilities.base64Encode(t, Utilities.Charset.UTF_8); };
  var correo = ['To: ' + para, 'Subject: =?UTF-8?B?' + base64(asunto) + '?=', 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', base64(texto)].join('\r\n');
  return Gmail.Users.Messages.send({ raw: Utilities.base64EncodeWebSafe(correo) }, 'me');
}
function causa(x) { return /permission|scope|insufficient/i.test(String(x)) ? 'permiso' : 'gmail'; }

// Un pedido de cotización para quien las prepara: va a tu propia casilla, nunca a otra.
var PEDIDO = 'Pedido de Nexus: ';
function pedir(c) {
  var asunto = PEDIDO + String(c.asunto || '').replace(/[\r\n]+/g, ' ').slice(0, 120);
  var texto = String(c.texto || '').slice(0, 20000);
  if (!texto) return { enviado: false, motivo: 'datos' };
  try { despachar(Gmail.Users.getProfile('me').emailAddress, asunto, texto); } catch (x) { return { enviado: false, motivo: causa(x) }; }
  return { enviado: true };
}
// Las cotizaciones que esperan en Borradores.
function borrador(id) {
  var b = Gmail.Users.Drafts.get('me', id, { format: 'full' });
  var m = b.message;
  var nombres = [];
  (function mira(p) { if (p) { if (p.filename) nombres.push(p.filename); (p.parts || []).forEach(mira); } })(m.payload);
  return { borrador: b.id, mensaje: m.id, hilo: m.threadId, fecha: Number(m.internalDate), para: dato(m, 'to'), copia: dato(m, 'cc') + dato(m, 'bcc'), asunto: dato(m, 'subject'), adjuntos: nombres,
    texto: (parte(m.payload, 'text/plain') || parte(m.payload, 'text/html').replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|tr|li)>/gi, '\n').replace(/<[^>]+>/g, ' ')).slice(0, 6000) };
}
function esCotizacion(f) { return /cotizaci[oó]n/i.test(f.asunto); }
function cotizaciones() {
  var lista = Gmail.Users.Drafts.list('me', { q: 'subject:(cotizacion OR cotización) newer_than:60d', maxResults: 15 }).drafts || [];
  return { cotizaciones: lista.map(function (d) { return borrador(d.id); }).filter(esCotizacion) };
}
// Envía ese borrador tal como se oyó. Si alguien lo cambió después, no sale.
function aceptar(c) {
  var no = function (motivo) { return { enviado: false, motivo: motivo }; };
  if (!/^[\w-]{4,80}$/.test(String(c.borrador || ''))) return no('datos');
  var turno = LockService.getScriptLock();
  if (!turno.tryLock(15000)) return no('ocupado');
  try {
    var f;
    try { f = borrador(c.borrador); } catch (x) { return no('falta'); }
    if (f.mensaje !== c.mensaje) return no('cambio');
    if (!esCotizacion(f) || f.copia || (f.para.match(/@/g) || []).length !== 1 || f.para.toLowerCase().indexOf(String(c.para || '-').toLowerCase()) < 0) return no('datos');
    try { Gmail.Users.Drafts.send({ id: f.borrador }, 'me'); } catch (x) { return no(causa(x)); }
    return { enviado: true };
  } finally { turno.releaseLock(); }
}
// Lo enviado desde aquí no lleva la etiqueta de los catálogos: se recuerda para contarlo y reconocer si contestan.
function propios() { return JSON.parse(PropertiesService.getScriptProperties().getProperty('enviados') || '[]'); }
function conCatalogo() {
  var n = conversaciones('in:sent -to:me label:rys-prospeccion newer_than:120d');
  propios().forEach(function (x) { n[x.h] = true; });
  return n;
}

function revisar(p) {
  var desde = Math.floor((Number(p.desde) || 0) / 1000);
  var plazo = ' after:' + desde + (Number(p.hasta) ? ' before:' + Math.floor(Number(p.hasta) / 1000) : '');
  var nombres = etiquetas();
  var busca = String(p.buscar || '').replace(/[^0-9A-Za-zÀ-ÿ ]/g, ' ').replace(/\b(OR|AND|AROUND)\b/g, ' ').trim().slice(0, 60);
  var lista = Gmail.Users.Messages.list('me', { q: '-from:me -in:chats -category:promotions -category:social' + plazo + (busca ? ' ' + busca : ''), maxResults: 60 });
  // Una respuesta o un rebote queda en la misma conversación del catálogo: así se reconoce sin depender de etiquetas.
  var catalogos = conCatalogo();
  var rebotes = conversaciones('from:(mailer-daemon OR postmaster) -subject:delay newer_than:120d');
  var llegados = (lista.messages || []).filter(function (m) { return !(catalogos[m.threadId] && rebotes[m.threadId]); });
  var salida = {
    envia: true,
    cuenta: Gmail.Users.getProfile('me').emailAddress,
    correos: llegados.slice(0, 30).map(function (m) {
      var f = ficha(Gmail.Users.Messages.get('me', m.id, { format: 'metadata', metadataHeaders: ['From', 'Subject'] }), nombres);
      f.catalogo = !!catalogos[m.threadId];
      return f;
    }),
    mas: llegados.length > 30 || !!lista.nextPageToken
  };
  if (p.empresa) {
    var hilos = Gmail.Users.Threads.list('me', { q: 'label:rys-por-responder newer_than:30d', maxResults: 10 }).threads || [];
    salida.pendientes = hilos.map(function (t) {
      var ms = (Gmail.Users.Threads.get('me', t.id, { format: 'metadata', metadataHeaders: ['From', 'Subject'] }).messages || []).filter(enviado);
      return ms.length ? ficha(ms[ms.length - 1], nombres) : null;
    }).filter(function (f) { return f && !f.mio; });
  }
  if (p.empresa || p.catalogos) {
    var salidos = Gmail.Users.Messages.list('me', { q: 'in:sent -to:me label:rys-prospeccion' + plazo, maxResults: 500 }).messages || [];
    var ya = {};
    salidos.forEach(function (m) { ya[m.id] = true; });
    propios().forEach(function (x) { if (!ya[x.i] && x.f >= desde * 1000 && !(Number(p.hasta) && x.f >= Number(p.hasta))) salidos.unshift({ id: x.i, threadId: x.h }); });
    salida.total = salidos.length;
    salida.enviados = salidos.slice(0, 60).map(function (m) {
      var c = Gmail.Users.Messages.get('me', m.id, { format: 'metadata', metadataHeaders: ['To', 'Subject'] });
      return { id: m.id, fecha: Number(c.internalDate), para: dato(c, 'to'), asunto: dato(c, 'subject'), texto: c.snippet || '', rebote: !!rebotes[m.threadId] };
    });
  }
  return salida;
}
// Lo conversado con una empresa en el último año: lo que se le envió y lo que contestó.
function conversado(c) {
  var correo = /^[\w.+-]+@[\w.-]+$/.test(c.correo) ? c.correo : '';
  var dominio = /^[\w-]+(\.[\w-]+)+$/.test(c.dominio) ? c.dominio : '';
  var nombre = String(c.nombre || '').replace(/[^0-9A-Za-zÀ-ÿ&. ]/g, ' ').trim().slice(0, 80);
  var busca = [];
  if (correo) busca.push('{from:' + correo + ' to:' + correo + '}');
  if (dominio) busca.push('{from:' + dominio + ' to:' + dominio + '}');
  if (nombre) busca.push('in:sent label:rys-prospeccion "Estimados de ' + nombre + '"');
  var nombres = etiquetas();
  var vistos = {};
  var mios = {};
  propios().forEach(function (x) { mios[x.i] = true; });
  var salida = [];
  busca.forEach(function (q) {
    (Gmail.Users.Threads.list('me', { q: q + ' -in:chats -in:drafts newer_than:1y', maxResults: 8 }).threads || []).forEach(function (t) {
      if (vistos[t.id]) return;
      vistos[t.id] = true;
      var ms = (Gmail.Users.Threads.get('me', t.id, { format: 'metadata', metadataHeaders: ['From', 'To', 'Subject'] }).messages || []).filter(enviado);
      var fichas = ms.map(function (m) { var f = ficha(m, nombres); f.para = dato(m, 'to'); return f; });
      var esCatalogo = function (f) { return f.mio && (mios[f.id] || f.etiquetas.some(function (e) { return /prospecci/i.test(e); })); };
      var catalogo = fichas.some(esCatalogo);
      var rebote = fichas.some(function (f) { return /mailer-daemon|postmaster/i.test(f.de) && !/delay/i.test(f.asunto); });
      fichas.forEach(function (f) { f.catalogo = f.mio ? esCatalogo(f) : catalogo; f.rebote = rebote; salida.push(f); });
    });
  });
  salida.sort(function (a, b) { return b.fecha - a.fecha; });
  return { cliente: salida.slice(0, 30), envia: true };
}
// Un borrador aparece dentro de la conversación, pero nadie lo ha recibido.
function enviado(m) { return (m.labelIds || []).indexOf('DRAFT') < 0; }
// Lo que espera respuesta: lo marcado por responder y los clientes que contestaron un catálogo, con el borrador más nuevo si lo hay.
// Un borrador anterior al último mensaje contestaba otra cosa, así que no cuenta.
function porContestar() {
  var catalogos = conCatalogo();
  var rebotes = conversaciones('from:(mailer-daemon OR postmaster) -subject:delay newer_than:120d');
  var ids = (Gmail.Users.Threads.list('me', { q: 'label:rys-por-responder newer_than:30d', maxResults: 15 }).threads || []).map(function (t) { return t.id; });
  Object.keys(conversaciones('-from:me -in:chats -category:promotions -category:social newer_than:60d')).forEach(function (id) {
    if (catalogos[id] && !rebotes[id] && ids.indexOf(id) < 0) ids.push(id);
  });
  return { porContestar: ids.slice(0, 25).map(function (id) {
    var ms = (Gmail.Users.Threads.get('me', id, { format: 'metadata', metadataHeaders: ['From', 'Subject'] }).messages || []).sort(function (a, b) { return a.internalDate - b.internalDate; });
    var ultimo = ms.filter(enviado).pop();
    if (!ultimo || (ultimo.labelIds || []).indexOf('SENT') >= 0) return null;
    var f = leer(ultimo.id).correo;
    f.hilo = id;
    f.catalogo = !!catalogos[id];
    var borrador = ms.filter(function (m) { return !enviado(m) && Number(m.internalDate) > f.fecha; }).pop();
    if (borrador && !f.delicado) {
      var b = leer(borrador.id).correo;
      f.borrador = { id: b.id, texto: b.texto };
    }
    return f;
  }).filter(Boolean) };
}
function conversaciones(q) {
  var n = {};
  (Gmail.Users.Messages.list('me', { q: q, maxResults: 500 }).messages || []).forEach(function (m) { n[m.threadId] = true; });
  return n;
}
function etiquetas() {
  var n = {};
  (Gmail.Users.Labels.list('me').labels || []).forEach(function (l) { if (l.type === 'user') n[l.id] = l.name; });
  return n;
}
function dato(m, cual) {
  var h = ((m.payload && m.payload.headers) || []).filter(function (x) { return x.name.toLowerCase() === cual; })[0];
  return h ? h.value : '';
}
function ficha(m, nombres) {
  var ids = m.labelIds || [];
  var suyas = ids.map(function (i) { return nombres[i]; }).filter(Boolean);
  var f = {
    id: m.id, fecha: Number(m.internalDate), de: dato(m, 'from'), asunto: dato(m, 'subject'), texto: m.snippet || '',
    etiquetas: suyas, personal: ids.indexOf('CATEGORY_PERSONAL') >= 0, leido: ids.indexOf('UNREAD') < 0, mio: ids.indexOf('SENT') >= 0
  };
  // Los códigos y claves no salen de Gmail.
  if (delicado(f)) { f.asunto = ''; f.texto = ''; f.delicado = true; }
  return f;
}
function delicado(f) {
  if (f.etiquetas.some(function (e) { return /cuentas y accesos/i.test(e); })) return true;
  if (f.etiquetas.some(function (e) { return /clientes|cotizaciones|proveedores/i.test(e); })) return false;
  return /c[oó]digo|verificaci[oó]n|verification|\bcode\b|contrase|\bclave|password|passcode|restablec|iniciar? (de )?sesi/i.test(f.asunto + ' ' + f.texto);
}
function leer(id) {
  if (!/^[0-9a-f]{8,32}$/.test(id)) return { error: 'correo' };
  var m = Gmail.Users.Messages.get('me', id, { format: 'full' });
  var f = ficha(m, etiquetas());
  if (!f.delicado) {
    var todo = parte(m.payload, 'text/plain') || parte(m.payload, 'text/html').replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|tr|li)>/gi, '\n').replace(/<[^>]+>/g, ' ');
    if (delicado({ etiquetas: f.etiquetas, asunto: '', texto: todo.slice(0, 3000) })) { f.asunto = ''; f.texto = ''; f.delicado = true; } else f.texto = todo.slice(0, 6000);
  }
  return { correo: f };
}
function parte(p, tipo) {
  if (!p) return '';
  if (p.mimeType === tipo && p.body && p.body.data) {
    var d = p.body.data;
    return Utilities.newBlob(typeof d === 'string' ? Utilities.base64DecodeWebSafe(d) : d).getDataAsString('UTF-8');
  }
  return (p.parts || []).reduce(function (t, x) { return t || parte(x, tipo); }, '');
}
`}`;
