// El recorrido del día: cada cierto tiempo se anota dónde está el celular, para saber por dónde anduvo.
// Funciona mientras Nexus esté abierto o atento, y no sale del teléfono. En Conducir lo hace el copiloto.
import { preciseSpot } from './bitacora.js';
import { place } from './equipo.js';
import { passBy } from './jornada.js';
import { kmBetween } from './lugares.js';
import { settings } from './settings.js';

const MIN = 60000;
const MOVING = MIN; // En movimiento, seguido, para no perder el camino.
const STILL = 4 * MIN; // Quieto, de vez en cuando, para cuidar la batería.

// busy: otra pantalla ya está anotando.
export function startTrail(busy) {
  if (place !== 'teléfono') return;
  let before = null;
  const beat = async () => {
    let wait = STILL;
    try {
      if (settings().trail && !busy() && !document.hidden) {
        const here = await preciseSpot();
        if (here) {
          if (before && kmBetween(before, here) > 0.2) wait = MOVING;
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
