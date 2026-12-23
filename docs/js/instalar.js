// Instalar la app de Android desde la página. El código de la app está en nexus-android/.
import { goBack, h, icon } from './ui.js';

// Al publicar un APK nuevo se sube version, igual que versionCode en nexus-android/app/build.gradle.
export const APK = { version: 1, url: 'nexus.apk' };
export const inApp = !!window.NexusApp;
const isAndroid = /android/i.test(navigator.userAgent);
export const canInstall = isAndroid && !inApp;

const step = (title, detail) => h('li', {}, h('strong', {}, title), detail);

export function installView() {
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('hoy') }, icon('back')), h('h1', {}, 'Instalar Nexus')),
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
      h('p', { class: 'hint' }, 'La app parte vacía: no ve lo que guardaste en el navegador. Para traer tus notas, tareas y gastos, haz un respaldo en Notas y ábrelo en la app. La música y los ajustes se agregan de nuevo.'),
    ].flat());
}
