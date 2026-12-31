// La pantalla para vincular el celular con el computador.
import { openUrl } from './apps.js';
import { linked, place, staysHome } from './equipo.js';
import { createLink, joinLink, linkCode, onStatus, setHome, status, sync, TOKEN_URL, unlink } from './enlace.js';
import { confirmBox, goBack, h, icon, pickFiles, toast } from './ui.js';

const phone = place === 'teléfono';
const other = phone ? 'computador' : 'celular';

export async function drawCode(canvas, text) {
  const { default: qrcode } = await import('./lib/qrcode.js');
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  const cell = 8;
  canvas.width = canvas.height = (size + 8) * cell;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (qr.isDark(y, x)) ctx.fillRect((x + 4) * cell, (y + 4) * cell, cell, cell);
}

let reader;
const loadReader = () => (reader ??= new Promise((resolve, reject) => {
  const s = h('script', { src: new URL('./lib/jsqr.js', import.meta.url).href, onload: () => resolve(window.jsQR), onerror: () => { reader = null; reject(new Error('No se pudo cargar el lector. Revisa tu conexión.')); } });
  document.head.append(s);
}));
// Lee el código en una foto de la pantalla. Se prueba en varios tamaños: de muy cerca, los puntos de la pantalla confunden.
export async function readCode(file) {
  const [jsQR, img] = await Promise.all([loadReader(), createImageBitmap(file, { imageOrientation: 'from-image' })]);
  for (const side of [1000, 700, 1500, 480, 2200]) {
    const scale = Math.min(1, side / Math.max(img.width, img.height));
    const canvas = h('canvas', { width: Math.round(img.width * scale), height: Math.round(img.height * scale) });
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const hit = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
    if (hit?.data) return hit.data;
  }
  return '';
}

const SAY = { ok: 'Al día', espera: 'Conectando', 'sin señal': 'Sin conexión', llave: 'Hay que volver a vincular', error: 'Con problemas' };
const since = (at) => { const min = Math.round((Date.now() - at) / 60000); return min < 1 ? 'recién' : min < 60 ? `hace ${min} min` : min < 1440 ? `hace ${Math.round(min / 60)} h` : `el ${new Date(at).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })}`; };
export const statusText = () => (status.state === 'ok' ? `Al día, ${since(status.at)}` : SAY[status.state]);

export function deviceView({ signal, rerender }) {
  const top = h('header', { class: 'top' }, h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('todo') }, icon('back')), h('h1', {}, 'Mis equipos'));
  const busy = async (button, work) => {
    button.disabled = true;
    try { await work(); toast('Listo. Tus equipos quedaron vinculados.'); rerender(); } catch (err) { toast(err.message); button.disabled = false; }
  };

  if (linked()) {
    const now = h('p', { class: 'meta', role: 'status' });
    const list = h('ul', { class: 'rows' });
    const draw = () => {
      now.textContent = `${statusText()}.${status.text ? ` ${status.text}` : ''}`;
      list.replaceChildren(...status.devices.map((d) => h('li', { class: 'row' }, h('div', { class: 'row-main with-icon' }, icon(d.name.startsWith('Celular') ? 'phone' : 'desk'), h('span', {}, h('strong', {}, d.name || 'Equipo'), h('span', {}, `Último cambio ${since(d.at)}`))))));
    };
    onStatus(draw, signal);
    draw();
    const slot = h('div', {});
    const reveal = async () => {
      const canvas = h('canvas', { class: 'qr code', role: 'img', 'aria-label': 'Código para vincular' });
      try { await drawCode(canvas, linkCode()); } catch { toast('No se pudo dibujar el código. Usa «Copiar código».'); }
      slot.replaceChildren(canvas,
        h('p', { class: 'hint' }, `En el ${other}, abre Nexus, entra a Todo, Mis equipos, y elige «Ya tengo el código». Quien tenga este código puede leer lo tuyo: no se lo muestres a nadie.`),
        h('div', { class: 'actions' }, h('button', { class: 'btn quiet', onclick: async () => { try { await navigator.clipboard.writeText(linkCode()); toast('Código copiado. Pégalo solo en tu otro equipo.'); } catch { toast('No se pudo copiar.'); } } }, 'Copiar código'),
          h('button', { class: 'btn quiet', onclick: () => slot.replaceChildren(show) }, 'Ocultar')));
    };
    const show = h('button', { class: 'btn', onclick: reveal }, 'Mostrar el código');
    slot.append(show);
    return h('div', { class: 'page' }, top, now, list,
      h('div', { class: 'actions day-line' }, h('button', { class: 'btn quiet', onclick: async (e) => { e.target.disabled = true; await sync(true); e.target.disabled = false; } }, 'Actualizar ahora')),
      phone && h('section', {}, h('h2', {}, 'Qué celular es este'),
        h('div', { class: 'actions' }, [[false, 'El que llevo conmigo'], [true, 'El antiguo, se queda en casa']].map(([home, text]) => h('button', { class: `btn${staysHome() === home ? '' : ' quiet'}`, 'aria-pressed': String(staysHome() === home), onclick: async () => { await setHome(home); toast(home ? 'Listo. Este no anota por dónde anda.' : 'Listo. Este anota tu camino.'); rerender(); } }, text))),
        h('p', { class: 'hint' }, 'El que llevas anota tu camino, tus paradas y los clientes cercanos. El de la casa los recibe, sin confundirlos con los suyos.')),
      h('section', {}, h('h2', {}, 'Sumar otro equipo'), slot),
      h('section', {}, h('h2', {}, 'Qué se comparte'),
        h('p', {}, 'Tu resumen diario, por dónde anduviste, visitas, ruta del día, viajes, lugares, tareas, notas con fotos, gastos, tu empresa, productos, rutinas, listas de YouTube, lecciones y lo que Nexus aprendió.'),
        h('p', { class: 'hint' }, 'Los audios guardados como archivo, la voz elegida y los permisos son de cada equipo. La copia queda cifrada en tu cuenta de GitHub.')),
      h('div', { class: 'actions end' }, h('button', { class: 'text danger', onclick: async () => {
        if (!await confirmBox('¿Desvincular este equipo?', 'Lo que ya tiene guardado se queda aquí, pero deja de recibir y enviar cambios.', 'Desvincular')) return;
        await unlink();
        rerender();
      } }, 'Desvincular este equipo')));
  }

  const code = h('input', { placeholder: 'NEXUS1…', autocomplete: 'off', spellcheck: false, 'aria-label': 'Código' });
  const token = h('input', { type: 'password', placeholder: 'github_pat_…', autocomplete: 'off', 'aria-label': 'Llave de GitHub' });
  const photo = async (e) => {
    const button = e.currentTarget;
    const [file] = await pickFiles('image/*', false);
    if (!file) return;
    await busy(button, async () => {
      const text = await readCode(file).catch(() => '');
      if (!text) throw new Error('No pude leer el código en esa foto. Tómala de frente, con el código completo y sin reflejos.');
      await joinLink(text);
    });
  };
  const join = h('section', {}, h('h2', {}, 'Ya tengo el código'),
    h('p', {}, 'En el equipo que ya está vinculado, entra a Mis equipos y toca «Mostrar el código».'),
    h('button', { class: 'btn', onclick: photo }, icon('image'), phone ? 'Tomarle una foto' : 'Abrir una foto del código'),
    h('form', { class: 'add day-line', onsubmit: (e) => { e.preventDefault(); busy(e.submitter ?? e.target.querySelector('button'), () => joinLink(code.value)); } }, code, h('button', { class: 'btn quiet' }, 'Vincular')));
  const first = h('section', {}, h('h2', {}, phone ? 'Es el primero que vinculo' : 'Vincular por primera vez'),
    h('ol', { class: 'steps' },
      h('li', {}, h('strong', {}, 'Crea una llave en GitHub'), 'Se abre con todo elegido. Baja, toca «Generate token» y copia la llave. Es gratis y solo sirve para guardar esta copia: no toca tus proyectos.',
        h('div', { class: 'actions day-line' }, h('button', { class: 'btn quiet', onclick: () => openUrl(TOKEN_URL) }, icon('link'), 'Abrir GitHub'))),
      h('li', {}, h('strong', {}, 'Pégala aquí'), h('form', { class: 'add day-line', onsubmit: (e) => { e.preventDefault(); busy(e.submitter ?? e.target.querySelector('button'), () => createLink(token.value)); } }, token, h('button', { class: 'btn' }, 'Vincular'))),
      h('li', {}, h('strong', {}, `Suma el ${other}`), 'Aquí mismo aparecerá un código para pasarlo.')));
  return h('div', { class: 'page' }, top,
    h('p', { class: 'meta' }, 'Lo que anotes en uno aparece en el otro: visitas, ruta, tareas, notas y tu empresa. Sin costo, y cifrado para que solo tus equipos lo lean.'),
    phone ? [join, first] : [first, join]);
}
