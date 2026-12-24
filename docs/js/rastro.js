// El recorrido del día: cada cierto tiempo se anota dónde está el celular, para saber por dónde anduvo.
// Funciona mientras Nexus esté abierto o atento, y no sale del teléfono. En Conducir lo hace el copiloto.
import { keepStop, watchStops } from './bitacora.js';
import { place } from './equipo.js';
import { passBy } from './jornada.js';
import { kmBetween } from './lugares.js';
import { settings } from './settings.js';

const MIN = 60000;
const MOVING = MIN / 2; // En movimiento, seguido, para no perder el camino.
const STILL = 3 * MIN; // Quieto, de vez en cuando, para cuidar la batería.

// busy: otra pantalla ya está anotando.
export function startTrail(busy) {
  if (place !== 'teléfono') return;
  let before = null;
  const beat = async () => {
    let wait = STILL;
    try {
      if (settings().trail && !busy() && !document.hidden) {
        const { here, left } = await watchStops();
        if (left) await keepStop(left);
        if (here) {
          if (before && kmBetween(before, here) > Math.max(0.06, 1.5 * Math.min(here.error, 200) / 1000)) wait = MOVING;
          before = here;
          await passBy(here);
        }
      }
    } catch (err) { console.warn('No se pudo anotar el recorrido', err); }
    setTimeout(beat, wait);
  };
  setTimeout(beat, 5000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) before = null; });
}
