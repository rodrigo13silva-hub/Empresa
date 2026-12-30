// El recorrido del día: cada cierto tiempo se anota dónde está el celular, para saber por dónde anduvo.
// Es también el pulso con que Nexus sabe si la persona está detenida o manejando.
// Funciona mientras Nexus esté abierto o atento, y solo va a sus equipos vinculados, cifrado. En Conducir lo hace el copiloto.
import { keepStop, preciseSpot, watchStops } from './bitacora.js';
import { place, staysHome } from './equipo.js';
import { passBy } from './jornada.js';
import { feel, nextPulse, SLOW } from './pulso.js';
import { settings } from './settings.js';
import { currentTrip, noticeLeaving, waiting } from './viaje.js';

// busy: otra pantalla ya está anotando.
export function startTrail(busy) {
  if (place !== 'teléfono') return;
  let timer = 0;
  let working = false;
  const pulse = async () => {
    if (working) return;
    working = true;
    clearTimeout(timer);
    let wait = SLOW;
    try {
      if (!busy() && !document.hidden && !staysHome()) {
        if (settings().trail) {
          const { here, left } = await watchStops();
          if (left) await keepStop(left);
          if (here) await passBy(here);
        } else feel(await preciseSpot()); // Sin guardar el recorrido: solo dónde está ahora.
        noticeLeaving();
        wait = nextPulse(waiting(currentTrip()));
      }
    } catch (err) { console.warn('No se pudo tomar la ubicación', err); }
    working = false;
    timer = setTimeout(pulse, wait);
  };
  timer = setTimeout(pulse, 3000);
  // Al volver a la app, al tiro: así responde según dónde está ahora.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pulse(); });
}
