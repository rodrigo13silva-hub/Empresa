// El Guardián en un celular y en un computador simulados: aparece, conversa de corrido, no tapa lo que se toca, señala y se esconde.
// Uso: node herramientas/monito/probar-monito.mjs [carpeta-para-fotos]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const DOCS = fileURLToPath(new URL('../../docs', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
let bad = 0;
const check = (ok, what) => { if (!ok) bad++; console.log(`${ok ? 'bien' : 'MAL '}  ${what}`); };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try { const body = await readFile(join(DOCS, path.endsWith('/') ? `${path}index.html` : path)); res.writeHead(200, { 'Content-Type': TYPES[extname(path) || '.html'] ?? 'application/octet-stream' }).end(body); } catch { res.writeHead(404).end(); }
}).listen(0);
await new Promise((ok) => { server.once('listening', ok); });
const home = `http://localhost:${server.address().port}/`;
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch(process.env.NAVEGADOR ? { channel: process.env.NAVEGADOR } : {});
const context = await browser.newContext({ serviceWorkers: 'block', locale: 'es-CL', timezoneId: 'America/Santiago', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['geolocation'], geolocation: { latitude: -34.44, longitude: -71.07 }, userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36' });
await context.route((url) => url.origin !== new URL(home).origin, (r) => r.abort());
const phone = () => {
  localStorage.setItem('ajustes', localStorage.getItem('ajustes') ?? JSON.stringify({ tutorial: false, tips: false }));
  Object.assign(window, { dicho: [], porOir: [], llamado: '', siempre: null });
  Object.defineProperty(window, 'speechSynthesis', { value: Object.assign(new EventTarget(), { getVoices: () => [{ voiceURI: 'x', name: 'x', lang: 'es-CL', localService: true, default: true }], cancel() {}, speak(u) { dicho.push(u.text); setTimeout(() => u.onend?.(new Event('end')), window.demora ?? 5); } }) });
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  // Cada dictado entrega la próxima frase. Sin frases, se calla como lo hace el teléfono.
  window.SpeechRecognition = window.webkitSpeechRecognition = class {
    start() { const text = porOir.shift(); this.t = setTimeout(() => { if (text) this.onresult?.({ results: [[{ transcript: text }]] }); this.t = setTimeout(() => this.onend?.(new Event('end')), 100); }, text ? 100 : 1500); }
    abort() { clearTimeout(this.t); this.onend?.(new Event('end')); }
    stop() { this.abort(); }
  };
  window.NexusApp = { version: 14, fondo: false, voz: null, abrir() {}, apps: async () => [], abrirApp() {}, siempre(si) { window.siempre = si; }, dictando: () => false, bloqueado: async () => false, bateria() {}, otra: () => null, mandarOtra() {},
    motor: { cargar: async () => {}, async escuchar({ onText, signal }) { const t = setInterval(() => { if (llamado) { const x = llamado; llamado = ''; onText(x); } }, 50); signal.addEventListener('abort', () => clearInterval(t)); } } };
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => ({ getTracks: () => [] }) } });
};
await context.addInitScript(phone);
const page = await context.newPage();
page.on('pageerror', (e) => check(false, `error en la página: ${e.message}`));
const photo = async (name, p = page) => { if (process.argv[2]) await p.screenshot({ path: join(process.argv[2], `${name}.png`) }); };
const until = (fn, arg, ms = 8000, p = page) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
const bubble = page.locator('.monito-globo');
const me = page.locator('.monito-yo');
// Cuánto tapa el Guardián, o su globo, de lo que se puede tocar en la página.
const covers = (sel, p = page) => p.evaluate((s) => {
  const a = document.querySelector(s).getBoundingClientRect();
  return [...document.querySelectorAll('#view :is(a, button, input), #tabs a')].filter((el) => { const r = el.getBoundingClientRect(); return r.width && el.checkVisibility() && Math.min(a.right, r.right) - Math.max(a.left, r.left) > 8 && Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top) > 8; }).map((el) => (el.ariaLabel || el.textContent).trim().slice(0, 30));
}, sel);

await page.goto(home);
check(await until(() => /Tócame y conversamos/.test(document.querySelector('.monito-globo:not([hidden])')?.innerText)), 'aparece en Inicio y se presenta');
await page.waitForTimeout(900);
await photo('m1-inicio');
check(!(await covers('.monito-yo')).length, `en Inicio no tapa ningún botón: ${await covers('.monito-yo')}`);
check(await page.evaluate(() => { const c = document.querySelector('.monito canvas'); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 0 && v > 200); }), 'se ve dibujado');

// Conversar de corrido: tres vueltas con un solo toque.
await page.evaluate(() => { dicho = []; porOir = ['hola', 'qué hora es', 'gracias']; });
await me.click();
check(await until(() => /Te escucho/.test(document.querySelector('.monito-que').textContent)), 'un toque y escucha');
check(await until(() => dicho.some((x) => /Son las|Es la|Tengo las|las .* con /.test(x)), null, 12000), `sigue conversando sin volver a tocarlo: ${await page.evaluate(() => dicho.join(' / '))}`);
check(await until(() => !porOir.length && document.querySelector('.monito-globo').hidden, null, 9000), 'con «gracias» termina y se calla');
check(await page.evaluate(() => !document.querySelector('.standby:not([hidden])') && location.hash !== '#conducir'), 'todo pasa en la misma pantalla');
// Dos frases que no eran para él cierran la conversación, para no contestarle a la tele.
await page.evaluate(() => { dicho = []; porOir = ['el ministro viajó ayer', 'la bolsa subió en Asia', 'el volante metió un golazo']; });
await me.click();
await until(() => document.querySelector('.monito-globo').hidden && dicho.length, null, 15000);
await page.waitForTimeout(2500);
check(await page.evaluate(() => porOir.length === 1), `no se queda conversando con la tele: ${await page.evaluate(() => `${dicho.join(' / ')} | ${porOir}`)}`);

// Escribirle.
await page.goto(`${home}#todo`);
await page.waitForTimeout(1500);
await photo('m2-todo');
check((await covers('.monito-yo')).length <= 1, `en Todo se para donde menos estorba: ${await covers('.monito-yo')}`);
await page.evaluate(() => { window.demora = 1200; dicho = []; });
await me.click();
await page.locator('.monito-globo input').fill('cuánto es 20 por 3');
await page.keyboard.press('Enter');
check(await until(() => /60/.test(document.querySelector('.monito-texto').textContent)), 'también se le escribe, y responde en el globo');
await photo('m3-habla');
await until(() => document.querySelector('.monito-globo').hidden);

// Mostrar cómo se hace algo.
await page.evaluate(() => { window.demora = 1800; dicho = []; porOir = ['cómo agrego una tarea']; });
await me.click();
const clear = () => { const mark = document.querySelector('.monito-marca:not([hidden])')?.getBoundingClientRect(); if (!mark) return 'sin marca'; const hit = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return Math.min(mark.right, b.right) - Math.max(mark.left, b.left) > 12 && Math.min(mark.bottom, b.bottom) - Math.max(mark.top, b.top) > 12; }; return `${hit('.monito-globo') ? 'globo encima ' : ''}${hit('.monito-yo') ? 'él encima' : ''}`; };
check(await until(() => location.hash === '#todo' && document.querySelector('.monito-marca:not([hidden])') && /Entra a Todo/.test(document.querySelector('.monito-texto').textContent)), `señala dónde se entra: ${await page.evaluate(() => `${location.hash} ${dicho.join(' / ')} | ${document.querySelector('.monito-globo').innerText} | ${porOir}`)}`);
await page.waitForTimeout(400);
await photo('m4-senala');
check(await page.evaluate(clear) === '', `no tapa lo que señala: ${await page.evaluate(clear)}`);
check(await until(() => location.hash === '#tareas' && document.querySelector('.monito-marca:not([hidden])') && /la escribes/.test(document.querySelector('.monito-texto').textContent), null, 12000), 'entra solo y muestra el cuadro para escribirla');
await page.waitForTimeout(400);
await photo('m5-tareas');
check(await page.evaluate(clear) === '', `tampoco ahí: ${await page.evaluate(clear)}`);
await me.click();
check(await until(() => document.querySelector('.monito-globo').hidden && document.querySelector('.monito-marca').hidden), 'un toque lo calla y deja de señalar');

// Explicar la pantalla abierta.
await page.evaluate(() => { window.demora = 300; dicho = []; porOir = ['qué hago aquí']; });
await page.waitForTimeout(600);
await me.click();
check(await until(() => dicho.some((x) => /Estas son tus tareas/.test(x)) && dicho.some((x) => /pedir hablando/.test(x)), null, 15000), `explica la pantalla: ${await page.evaluate(() => dicho.join(' / '))}`);
await until(() => document.querySelector('.monito-globo').hidden);

// Arrastrarlo: se queda donde lo dejan, también al volver a abrir.
const b = await me.boundingBox();
await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
await page.mouse.down();
await page.mouse.move(90, 480, { steps: 6 });
await page.mouse.up();
await page.waitForTimeout(1200);
check(await page.evaluate(() => { const r = document.querySelector('.monito-yo').getBoundingClientRect(); return r.left < 120 && r.top < 520 && document.querySelector('.monito-globo').hidden; }), 'se queda donde lo dejan, y arrastrarlo no lo hace escuchar');

// Donde no va.
await page.locator('.page form.add input').focus();
check(await until(() => document.querySelector('.monito').hidden), 'al escribir en la página se hace a un lado');
for (const [hash, why] of [['conducir', 'manejando no aparece'], ['transcribir', 'en Transcribir tampoco']]) {
  await page.goto(`${home}#${hash}`);
  await page.waitForTimeout(1200);
  check(await page.evaluate(() => !document.querySelector('.monito:not([hidden])') && !document.body.classList.contains('con-monito')), why);
}
// Con la app en segundo plano no deja el micrófono abierto, porque no pidió «siempre atento».
await page.goto(`${home}#notas`);
await until(() => document.querySelector('.monito:not([hidden])'));
check(await page.evaluate(() => window.siempre === false), 'no deja el celular escuchando con la app cerrada');
await page.evaluate(() => { porOir = ['escóndete']; });
await me.click();
check(await until(() => document.querySelector('.monito')?.hidden !== false && JSON.parse(localStorage.ajustes).monito === false, null, 9000), 'se esconde si se lo piden');

// En el computador.
const desk = await browser.newContext({ serviceWorkers: 'block', locale: 'es-CL', timezoneId: 'America/Santiago', viewport: { width: 1280, height: 800 } });
await desk.route((url) => url.origin !== new URL(home).origin, (r) => r.abort());
await desk.addInitScript(phone);
await desk.addInitScript(() => { delete window.NexusApp; });
const pc = await desk.newPage();
pc.on('pageerror', (e) => check(false, `error en el computador: ${e.message}`));
await pc.goto(home);
check(await until(() => document.querySelector('.monito:not([hidden])') && document.body.classList.contains('desk'), null, 8000, pc), 'también está en el computador');
await pc.waitForTimeout(900);
await photo('m6-pc', pc);
await pc.evaluate(() => { window.demora = 2500; });
await pc.locator('#command input').fill('cómo anoto un gasto');
await pc.keyboard.press('Enter');
check(await until(() => location.hash === '#gastos' && document.querySelector('.monito-marca:not([hidden])') && /Aquí va/.test(document.querySelector('.monito-texto').textContent), null, 12000, pc), 'en el computador también va y señala');
await pc.waitForTimeout(500);
await photo('m7-pc-senala', pc);
check(await pc.evaluate(clear) === '', `sin tapar: ${await pc.evaluate(clear)}`);
// Dentro del programa de Windows camina por el escritorio, no por la página.
await desk.addInitScript(() => { window.NexusPC = {}; });
await pc.goto(`${home}?otra#oficina`);
await pc.waitForTimeout(1500);
check(await pc.evaluate(() => !document.querySelector('.monito:not([hidden])')), 'en el programa de Windows no hay dos');
await browser.close();
server.close();
console.log(bad ? `${bad} problemas` : 'Todo bien');
process.exit(bad ? 1 : 0);
