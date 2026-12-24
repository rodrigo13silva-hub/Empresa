// Instalar la app de Android desde la página. El código de la app está en nexus-android/.
import { place } from './equipo.js';
import { goBack, h, icon, toast } from './ui.js';

// Al publicar un APK nuevo se sube version, igual que versionCode en nexus-android/app/build.gradle.
export const APK = { version: 13, url: 'nexus.apk' };
export const inApp = !!window.NexusApp;
const isAndroid = /android/i.test(navigator.userAgent);
const standalone = matchMedia('(display-mode: standalone)').matches;
export const canInstall = !inApp && !standalone && (isAndroid || place === 'computador');

// Chrome y Edge avisan cuando la página se puede instalar como programa: se guarda para el botón.
let prompt = null;
let redraw = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; redraw?.(); });
window.addEventListener('appinstalled', () => { prompt = null; toast('Nexus quedó instalado. Búscalo en el menú Inicio.'); redraw?.(); });
function onComputer() {
  const slot = h('div', {});
  redraw = () => slot.replaceChildren(...(standalone ? [h('p', {}, 'Ya lo estás usando como programa.')] : prompt ? [
    h('button', { class: 'btn install', onclick: async () => { const p = prompt; prompt = null; await p.prompt(); redraw(); } }, icon('desk'), 'Instalar en este computador'),
    h('p', { class: 'hint' }, 'Queda con su ícono en el menú Inicio y se abre en su propia ventana. No pesa casi nada y se actualiza solo.')] : [
    h('p', {}, 'Desde el menú de tu navegador, arriba a la derecha:'),
    h('ol', { class: 'steps' }, step('En Chrome', 'Entra a «Enviar, guardar y compartir» y elige «Instalar página como aplicación».'), step('En Edge', 'Entra a «Más herramientas», «Aplicaciones», y elige «Instalar este sitio como una aplicación».')),
    h('p', { class: 'hint' }, 'Si ya lo instalaste, ábrelo desde el menú Inicio.')]));
  redraw();
  return h('section', {}, h('h2', {}, 'En este computador'), slot);
}

const step = (title, detail) => h('li', {}, h('strong', {}, title), detail);

export function installView() {
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('hoy') }, icon('back')), h('h1', {}, 'Instalar Nexus')),
    place === 'computador' && onComputer(),
    place === 'computador' && h('h2', {}, 'En tu Android'),
    inApp ? h('p', {}, 'Ya estás usando la app instalada.') : [
      isAndroid
        ? h('a', { class: 'btn install', href: APK.url, download: 'nexus.apk' }, icon('phone'), 'Descargar para Android')
        : [h('p', {}, 'Escanea este código con la cámara de tu Android.'), h('img', { class: 'qr', src: 'icons/qr-instalar.png', alt: 'Código QR para instalar Nexus', width: 240, height: 240 })],
      h('ol', { class: 'steps' },
        step('Descarga y abre el archivo', 'Cuando termine, toca «Abrir» o búscalo en Descargas.'),
        step('Permite la instalación', 'Android avisa porque Nexus no viene de Play Store. Toca «Configuración», activa «Permitir de esta fuente» y vuelve atrás.'),
        step('Toca «Instalar»', 'Si Play Protect pregunta, elige «Más detalles» y después «Instalar de todos modos».'),
        step('Activa manos libres', 'En Nexus, entra a Ajustes, toca «Activar» y permite el micrófono y las notificaciones.')),
      h('p', { class: 'hint' }, 'En Samsung, si no te deja, desactiva «Bloqueador automático» en Ajustes, Seguridad y privacidad. Puedes volver a activarlo después de instalar.'),
      h('p', { class: 'hint' }, 'La app parte vacía: no ve lo que guardaste en el navegador. Para traer tus cosas, vincúlala en Todo, Mis equipos. La música guardada como archivo se agrega de nuevo.'),
    ].flat());
}
