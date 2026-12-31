// Conversa con Nexus en un celular y un computador simulados: busca un cliente, le envía el catálogo, pide su cotización y acepta la que está lista.
// Todo es inventado, y ningún correo sale: Google está simulado.
// Correr: python3 -m http.server 8123 -d docs, y en otra ventana: node herramientas/visita/probar-ofrecer.mjs [carpeta para las capturas]
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2];
let bad = 0;
const check = (ok, what) => { console.log(`${ok ? 'bien' : 'MAL '}  ${what}`); if (!ok) bad++; };
const NOW = Date.now();
const day = (n) => new Date(NOW - n * 86400000).toISOString().slice(0, 10);

const directory = { app: 'nexus-empresas', fecha: '2026-12-30', fuente: 'Prueba', agentes: 'https://claude.ai/project/prueba', rubros: ['Viña', 'Transporte'], empresas: [
  ['e1', 'Viña Inventada Uno', 0, 'San Vicente de Tagua Tagua', -34.4385, -71.0775, '+56911111111', 'uno@prueba.cl', '', ''],
  ['e2', 'Transportes Inventados Dos', 1, 'San Vicente de Taguatagua', -34.4395, -71.0785, '+56922222222', '', '', ''],
  ['e3', 'Viña Reciente Tres', 0, 'San Vicente de Tagua Tagua', -34.4375, -71.0765, '', 'tres@prueba.cl', '', ''],
  ['e4', 'Viña Lejana Cuatro', 0, 'Curicó', -34.98, -71.23, '', 'cuatro@prueba.cl', '', ''],
], contactos: [['', 'tres@prueba.cl', day(6), 'Viña', false]], costos: { fecha: '2026-12-30', productos: { 'Pantalón Cargo Alta Resistencia': [10000, 15000] } },
envio: { cuenta: 'prueba@prueba.cl', asunto: 'Catálogo de {catalogo} para {empresa}', correo: 'Hola {empresa}. {enlace}', whatsapp: 'Hola {empresa}. {enlace}' } };

const setup = () => {
  Object.assign(window, { dicho: [], respuestas: [], abierto: [] });
  const synth = Object.assign(new EventTarget(), { getVoices: () => [{ voiceURI: 'x', name: 'x', lang: 'es-CL', localService: true, default: true }], cancel() {}, speak(u) { dicho.push(u.text); setTimeout(() => u.onend?.(new Event('end')), 5); } });
  Object.defineProperty(window, 'speechSynthesis', { value: synth });
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  window.SpeechRecognition = window.webkitSpeechRecognition = class {
    start() { const said = respuestas.shift(); setTimeout(() => { if (said) this.onresult?.({ results: [[{ transcript: said }]] }); setTimeout(() => this.onend?.(new Event('end')), 30); }, 60); } abort() {} stop() {}
  };
  window.open = (u) => { abierto.push(u); return {}; };
};
const browser = await chromium.launch(process.env.NAVEGADOR ? { channel: process.env.NAVEGADOR } : {});
async function device(name, options) {
  const context = await browser.newContext({ locale: 'es-CL', timezoneId: 'America/Santiago', serviceWorkers: 'block', permissions: ['geolocation'], geolocation: { latitude: -34.4380, longitude: -71.0770 }, ...options });
  await context.addInitScript(setup);
  const google = { requests: [], drafts: [], old: false, past: [] };
  await context.route('https://script.google.com/**', (route) => {
    const body = JSON.parse(route.request().postData());
    google.requests.push(body);
    const answer = google.old ? { correos: [] } : body.enviar || body.pedir || body.aceptar ? { enviado: true } : body.cotizaciones ? { cotizaciones: google.drafts } : body.cliente ? { cliente: google.past, envia: true } : { correos: [], enviados: [], total: 0, envia: true, cuenta: 'prueba@prueba.cl' };
    route.fulfill({ json: answer, headers: { 'access-control-allow-origin': '*' } });
  });
  await context.route(/^https:\/\/(?!script\.google)/, (r) => r.abort());
  const page = await context.newPage();
  page.on('pageerror', (e) => check(false, `${name}: error de la página: ${e.message}`));
  await page.goto('http://localhost:8123/');
  await page.evaluate(async (dir) => {
    const [P, D] = [await import('/js/prospectos.js'), await import('/js/db.js')];
    await P.importDirectory(new File([JSON.stringify(dir)], 'd.json'));
    await D.put('datos', { id: 'correo', url: 'https://script.google.com/macros/s/AKfycbzPruebaPruebaPruebaPrueba/exec', clave: 'a'.repeat(64), cuenta: 'prueba@prueba.cl' });
  }, directory);
  await page.goto('http://localhost:8123/#conducir');
  await page.reload();
  await page.waitForTimeout(800);
  const tell = (order, ...answers) => page.evaluate(async ([text, list]) => {
    dicho.length = 0; respuestas = list;
    const detail = { text };
    dispatchEvent(new CustomEvent('nexusorden', { detail, cancelable: true }));
    await Promise.race([detail.done, new Promise((r) => { setTimeout(r, 9000); })]);
    return dicho.join(' ');
  }, [order, answers]);
  const last = (kind) => google.requests.filter((r) => r[kind]).at(-1)?.[kind];
  const shot = (n) => shots && page.screenshot({ path: `${shots}/${name}-${n}.png` });
  return { page, google, tell, last, shot };
}

for (const [name, options] of [['celular', devices['Pixel 7']], ['computador', { viewport: { width: 1366, height: 820 } }]]) {
  console.log(`\n${name}`);
  const { page, google, tell, last, shot } = await device(name, options);
  let said = await tell('busca un cliente nuevo en la zona de San Vicente de Tagua Tagua', '');
  check(/Encontré Viña Inventada Uno/.test(said), `lo encuentra: ${said}`);
  await shot('encontrado');
  said = await tell('ahora envíale un catálogo', 'sí, envíaselo');
  check(/Le mando el catálogo de .+ a Viña Inventada Uno.*por correo.*¿Lo envío\?.*Listo, le envié/.test(said) && last('enviar')?.para === 'uno@prueba.cl', `lo envía después del sí: ${said}`);
  let before = google.requests.filter((r) => r.enviar).length;
  said = await tell('envíale un catálogo', 'no');
  check(/hace menos de dos meses/.test(said) && google.requests.filter((r) => r.enviar).length === before, `no lo repite sin avisar: ${said}`);
  said = await tell('busca otro cliente en San Vicente de Tagua Tagua', '');
  check(/Transportes Inventados Dos/.test(said) && !/Reciente/.test(said), `el otro no es el ya escrito: ${said}`);
  said = await tell('envíale un catálogo', 'sí');
  check(/WhatsApp/.test(said) && google.requests.filter((r) => r.enviar).length === before, `sin correo, WhatsApp queda para tocar: ${said}`);
  await shot('whatsapp');
  said = await tell('envíale un catálogo a Viña Reciente Tres', 'ya');
  check(/ya le escribiste/.test(said) && google.requests.filter((r) => r.enviar).length === before, `a quien se le escribió hace 6 días avisa, y un «ya» no basta: ${said}`);
  said = await tell('busca clientes en la zona donde me encuentro ahora');
  check(/Cerca de aquí hay/.test(said) && !/Reciente/.test(said), `donde está: ${said}`);

  said = await tell('cotízale 20 pantalones cargo negros a Viña Lejana Cuatro', 'ponle 60', 'súmale 19', 'sí');
  check(/veinte Pantalón Cargo.*negros: te cuesta diez mil.*quince mil.*cincuenta por.*dieciséis mil.*sesenta por.*diecisiete mil novecientos.*setenta y nueve por.*Listo, salió el pedido de cotización/.test(said), `cotiza y cambia la ganancia: ${said}`);
  const asked = last('pedir');
  check(/17\.900/.test(asked?.texto) && /pdf#page=\d+/.test(asked.texto) && /cuatro@prueba\.cl/.test(asked.texto) && /borrador en Gmail/.test(asked.texto), 'el pedido lleva precio, página, cliente y dónde dejarla');
  if (name === 'celular') console.log(asked.asunto, '\n', asked.texto);
  said = await tell('está lista la cotización');
  check(/Todavía no hay cotizaciones listas/.test(said), `aún no está: ${said}`);
  check(/Total con IVA: \$426\.020/.test(asked.texto) && /Curicó/.test(asked.texto), 'y el total con IVA y la comuna');
  google.drafts = [{ borrador: 'r12345', mensaje: 'abc123', hilo: 'abc123', fecha: Date.now() + 1000, para: 'Viña <cuatro@prueba.cl>', copia: '', asunto: 'Cotización COT-20261231-01 · RYS Ropa Corporativa SPA', adjuntos: ['cotizacion.pdf'], texto: 'Estimados:\nTotal: $426.020\nSaludos' }];
  said = await tell('está lista la cotización', 'déjala para después');
  check(/Cotización para Viña Lejana Cuatro.*cuatrocientos veintiséis mil veinte pesos.*setenta y nueve por.*La dejo para después/.test(said) && !/Ojo/.test(said) && !last('aceptar'), `la lee y la deja: ${said}`);
  await page.goto('http://localhost:8123/#correos'); await page.waitForTimeout(900);
  check(await page.getByText('Cotizaciones por aceptar').count() === 1, 'está en Correos para abrirla');
  await shot('correos');
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check(wide <= 0, 'no se sale de la pantalla');
  await page.goto('http://localhost:8123/#conducir'); await page.waitForTimeout(500);
  said = await tell('está lista la cotización', 'ponle 60', 'sí');
  const fix = last('pedir');
  check(/salió el pedido de corrección/.test(said) && /^corregir/.test(fix.asunto) && /cuatro@prueba\.cl/.test(fix.texto) && /20 × .*\$16\.000/.test(fix.texto) && /Total con IVA: \$380\.800/.test(fix.texto), `pide corregirla completa: ${said}`);
  said = await tell('está lista la cotización', 'envíala');
  check(/Todavía no hay cotizaciones listas/.test(said) && !last('aceptar'), `la vieja ya no se ofrece: ${said}`);
  google.drafts = [{ ...google.drafts[0], borrador: 'r67890', mensaje: 'def456', fecha: Date.now() + 1000, asunto: 'Cotización COT-20261231-02 · RYS Ropa Corporativa SPA', texto: 'Total: $380.800' }, google.drafts[0]];
  said = await tell('está lista la cotización', 'envíala');
  check(/le envié la cotización a Viña Lejana Cuatro/.test(said) && !/Hay dos/.test(said) && last('aceptar')?.borrador === 'r67890' && last('aceptar').mensaje === 'def456', `la envía al aceptarla: ${said}`);
  google.old = true;
  said = await tell('cotízale 10 gorros safari a Viña Lejana Cuatro', 'sí');
  check(/no tengo su costo/.test(said) && /copiarla|agentes/.test(said), `con el lector anterior, queda para copiar: ${said}`);
  said = await tell('cotízale pantalones cargo a Viña Lejana Cuatro', 'unos treinta', 'no');
  check(/Cuántas unidades de Pantalón Cargo.*treinta Pantalón Cargo/.test(said), `sin cantidad, la pregunta: ${said}`);
  said = await tell('envíale el catálogo a Viña Lejana Cuatro', 'sí');
  check(/actualiza el lector/.test(said), `y el catálogo, para tocar: ${said}`);
}
await browser.close();
console.log(bad ? `\n${bad} mal` : '\nTodo bien');
process.exit(bad ? 1 : 0);
