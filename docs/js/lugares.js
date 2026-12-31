// Centro aproximado de cada comuna (GeoNames), para ordenar por cercanía sin consultar ningún servicio.
const COMUNAS = {
  'Buin': [-33.733, -70.743], 'Chillán': [-36.607, -72.103], 'Concepción': [-36.827, -73.05], 'La Serena': [-29.905, -71.249], 'Los Ángeles': [-37.47, -72.354], 'San Antonio': [-33.593, -71.622], 'Santiago': [-33.457, -70.648], 'Temuco': [-38.74, -72.598], 'Valparaíso': [-33.036, -71.63],
  'Chimbarongo': [-34.712, -71.043], 'Chépica': [-34.727, -71.273], 'Codegua': [-34.036, -70.669],
  'Coinco': [-34.267, -70.957], 'Coltauco': [-34.288, -71.084], 'Constitución': [-35.333, -72.412], 'Curicó': [-34.983, -71.239],
  'Doñihue': [-34.226, -70.965], 'Graneros': [-34.069, -70.727], 'Las Cabras': [-34.29, -71.306], 'Linares': [-35.847, -71.593],
  'Lolol': [-34.737, -71.611], 'Machalí': [-34.181, -70.649], 'Malloa': [-34.44, -70.942], 'Marchigüe': [-34.398, -71.619],
  'Melipilla': [-33.689, -71.215], 'Molina': [-35.114, -71.282], 'Mostazal': [-33.982, -70.71], 'Nancagua': [-34.652, -71.197],
  'Olivar': [-34.21, -70.819], 'Palmilla': [-34.593, -71.364], 'Paredones': [-34.648, -71.899], 'Parral': [-36.143, -71.826],
  'Peralillo': [-34.478, -71.48], 'Peumo': [-34.387, -71.176], 'Pichidegua': [-34.355, -71.288], 'Pichilemu': [-34.383, -72],
  'Placilla': [-34.636, -71.117], 'Pumanque': [-34.606, -71.643], 'Quinta de Tilcoco': [-34.356, -70.965], 'Rancagua': [-34.169, -70.741],
  'Rengo': [-34.406, -70.858], 'Requínoa': [-34.286, -70.817], 'Romeral': [-34.961, -71.123], 'San Bernardo': [-33.592, -70.7],
  'San Clemente': [-35.538, -71.487], 'San Fernando': [-34.585, -70.99], 'San Vicente de Tagua Tagua': [-34.439, -71.078],
  'Santa Cruz': [-34.639, -71.366], 'Talca': [-35.423, -71.65],
  'La Estrella': [-34.206, -71.653], 'Litueche': [-34.115, -71.723], 'Teno': [-34.871, -71.158],
  // Región Metropolitana (Overture Maps). Faltan a propósito las que también son nombre de calles o de santos: Providencia, Independencia, San Miguel…
  'Alhué': [-34.034, -71.1], 'Calera de Tango': [-33.629, -70.777], 'Cerrillos': [-33.5, -70.72], 'Cerro Navia': [-33.422, -70.738],
  'Colina': [-33.208, -70.672], 'Conchalí': [-33.384, -70.675], 'Curacaví': [-33.401, -71.13], 'El Monte': [-33.683, -70.998],
  'Estación Central': [-33.465, -70.7], 'Huechuraba': [-33.362, -70.663], 'Isla de Maipo': [-33.746, -70.889], 'La Cisterna': [-33.53, -70.663],
  'La Florida': [-33.54, -70.585], 'La Granja': [-33.54, -70.622], 'La Pintana': [-33.576, -70.635], 'Lampa': [-33.292, -70.813],
  'Las Condes': [-33.412, -70.549], 'Lo Barnechea': [-33.349, -70.516], 'Lo Espejo': [-33.516, -70.691], 'Lo Prado': [-33.447, -70.724],
  'Macul': [-33.49, -70.597], 'Maipú': [-33.51, -70.771], 'María Pinto': [-33.514, -71.124], 'Ñuñoa': [-33.457, -70.597],
  'Padre Hurtado': [-33.573, -70.809], 'Paine': [-33.813, -70.738], 'Pedro Aguirre Cerda': [-33.493, -70.676], 'Peñaflor': [-33.608, -70.878],
  'Peñalolén': [-33.48, -70.558], 'Pirque': [-33.676, -70.556], 'Pudahuel': [-33.451, -70.756], 'Puente Alto': [-33.593, -70.576],
  'Quilicura': [-33.36, -70.733], 'Quinta Normal': [-33.428, -70.703], 'Renca': [-33.403, -70.725], 'San José de Maipo': [-33.637, -70.353],
  'San Ramón': [-33.543, -70.642], 'Talagante': [-33.665, -70.926], 'Tiltil': [-33.09, -70.92], 'Vitacura': [-33.387, -70.569],
};

const rad = (deg) => (deg * Math.PI) / 180;
export function kmBetween([lat1, lon1], [lat2, lon2]) {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

// Ordena comunas de la más cercana a la más lejana, en línea recta. Las que no están en la tabla se omiten.
export const nearest = (here, names) => names.filter((n) => COMUNAS[n])
  .map((name) => ({ name, km: Math.round(kmBetween(here, COMUNAS[name])) }))
  .sort((a, b) => a.km - b.km);

export const distanceTo = (here, comuna) => Math.round(kmBetween(here, COMUNAS[comuna]));
export const comunaSpot = (name) => COMUNAS[name];
export const comunas = () => Object.keys(COMUNAS).sort((a, b) => a.localeCompare(b, 'es'));
// La comuna de la tabla que queda más cerca, si está a menos de 80 kilómetros.
export const comunaAt = (here) => { const near = nearest(here, comunas())[0]; return near.km < 80 ? near.name : ''; };

// La ubicación se usa solo dentro del teléfono: no se guarda ni se envía.
export function whereAmI() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('Este teléfono no entrega la ubicación.')); return; }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { localStorage.setItem('ubicacion', '1'); resolve([coords.latitude, coords.longitude]); },
      (err) => reject(new Error(err.code === 1 ? 'Permite la ubicación para Nexus en los ajustes del teléfono.' : 'No pude saber dónde estás. Prueba de nuevo con mejor señal.')),
      { timeout: 10000, maximumAge: 120000 },
    );
  });
}

// Si el permiso ya está dado. La app de Android no lo informa, así que ahí se recuerda si alguna vez funcionó.
export async function locationReady() {
  try {
    const { state } = await navigator.permissions.query({ name: 'geolocation' });
    return state === 'granted' || (!!window.NexusApp && localStorage.getItem('ubicacion') === '1');
  } catch { return false; }
}
// Lo que dejó el último pulso de ubicación (pulso.js).
export const lastPulse = () => { try { return JSON.parse(localStorage.getItem('pulso') ?? 'null'); } catch { return null; } };
const pulsed = (minutes) => { const s = lastPulse(); return s?.at && Date.now() - s.last < minutes * 60000 ? s.at : null; };
// La ubicación sin preguntar nada: no es momento de pedir permisos mientras se conduce. Sin permiso o sin señal, null.
// Un pulso recién tomado responde al tiro; uno de hace un rato sirve si no hay señal.
export const quietPlace = async () => (await locationReady() ? pulsed(1.5) ?? whereAmI().catch(() => pulsed(10)) : null);
