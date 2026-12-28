// Datos de fútbol. El teléfono los pide directo a ESPN, sin clave, sin servidor propio y sin costo.
// La última respuesta queda guardada para poder consultarla sin señal.
const API = 'https://site.api.espn.com/apis';
const ZONA = 'America/Santiago';
const MINUTO = 60000;

export const LIGAS = {
  'esp.1': { nombre: 'La Liga', de: 'de La Liga', descienden: 3 },
  'eng.1': { nombre: 'Premier League', de: 'de la Premier League', descienden: 3 },
  'chi.1': { nombre: 'Liga chilena', de: 'de la liga chilena', descienden: 2 },
};

// alias: formas de nombrarlo al hablar, sin tildes. busca: palabras que filtran sus noticias.
export const EQUIPOS = [
  { id: '86', liga: 'esp.1', nombre: 'Real Madrid', alias: ['real madrid', 'los merengues'] },
  { id: '4139', liga: 'chi.1', nombre: 'Universidad de Chile', alias: ['universidad de chile', 'la u', 'los azules', 'azul azul', 'la chile', 'el bulla', 'los chunchos'] },
  { id: '359', liga: 'eng.1', nombre: 'Arsenal', alias: ['arsenal'] },
  { id: '364', liga: 'eng.1', nombre: 'Liverpool', alias: ['liverpool'] },
  { id: '363', liga: 'eng.1', nombre: 'Chelsea', alias: ['chelsea', 'xabi alonso', 'xavi alonso', 'chabi alonso'], busca: /xabi alonso/i },
  { id: '360', liga: 'eng.1', nombre: 'Manchester United', alias: ['manchester united', 'man united'] },
];

// Si un jugador cambia de club, hay que actualizar aquí su equipo.
export const JUGADORES = [
  { id: '315668', liga: 'eng.1', equipo: '384', club: 'Crystal Palace', nombre: 'Darío Osorio', alias: ['osorio'] },
  { id: '231388', liga: 'esp.1', equipo: '86', club: 'Real Madrid', nombre: 'Kylian Mbappé', alias: ['mbappe', 'mbape', 'embape', 'embappe'] },
  { id: '291281', liga: 'esp.1', equipo: '86', club: 'Real Madrid', nombre: 'Jude Bellingham', alias: ['bellingham', 'belingam', 'jude'] },
  { id: '252107', liga: 'esp.1', equipo: '86', club: 'Real Madrid', nombre: 'Vinícius Júnior', alias: ['vinicius', 'vini'] },
];

const enCurso = new Map();

async function pedir(ruta, minutos, reducir) {
  const clave = `futbol:${ruta}`;
  let guardado = null;
  try { guardado = JSON.parse(localStorage.getItem(clave)); } catch { /* copia dañada: se pide de nuevo */ }
  if (guardado && Date.now() - guardado.t < minutos * MINUTO) return guardado;
  if (!enCurso.has(clave)) {
    enCurso.set(clave, (async () => {
      const corte = new AbortController();
      const tope = setTimeout(() => corte.abort(), 12000);
      try {
        const res = await fetch(`${API}/${ruta}`, { signal: corte.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
        if (!res.ok) throw new Error(`Respuesta ${res.status}`);
        const fila = { t: Date.now(), datos: reducir(await res.json()) };
        guardar(clave, fila);
        return fila;
      } finally {
        clearTimeout(tope);
        enCurso.delete(clave);
      }
    })());
  }
  try { return await enCurso.get(clave); } catch (err) {
    if (guardado) return { ...guardado, viejo: true };
    throw err;
  }
}

function guardar(clave, fila) {
  const texto = JSON.stringify(fila);
  try { localStorage.setItem(clave, texto); } catch {
    // Sin espacio: se borran las copias de fútbol, nunca los datos de la persona.
    Object.keys(localStorage).filter((k) => k.startsWith('futbol:')).forEach((k) => localStorage.removeItem(k));
    try { localStorage.setItem(clave, texto); } catch { /* se sigue sin copia */ }
  }
}

const ZONAS = [[/champions/i, 'champions'], [/europa/i, 'europa'], [/conference/i, 'conference'], [/relegation|descenso/i, 'descenso']];

export const tabla = (liga) => pedir(`v2/sports/soccer/${liga}/standings?lang=es&region=cl`, 10, (d) => {
  const filas = d.children[0].standings.entries.map((e) => {
    const s = Object.fromEntries(e.stats.map((x) => [x.name, x.value]));
    return {
      id: e.team.id, nombre: e.team.displayName, pos: s.rank, pj: s.gamesPlayed, g: s.wins, e: s.ties, p: s.losses,
      gf: s.pointsFor, gc: s.pointsAgainst, dg: s.pointDifferential, pts: s.points,
      zona: ZONAS.find(([re]) => re.test(e.note?.description ?? ''))?.[1] ?? '',
    };
  }).sort((a, b) => a.pos - b.pos);
  if (!filas.length) throw new Error('Tabla vacía');
  const { descienden } = LIGAS[liga];
  filas.slice(-descienden).forEach((f) => { f.zona = 'descenso'; });
  return filas;
});

function partido(e, liga) {
  const c = e.competitions[0];
  const st = (c.status ?? e.status).type;
  const lado = (cual) => {
    const x = c.competitors.find((k) => k.homeAway === cual);
    const s = typeof x.score === 'object' && x.score ? x.score : { displayValue: x.score };
    const penales = s.shootoutScore ?? x.shootoutScore;
    return { id: x.team.id, nombre: x.team.displayName, goles: s.displayValue ?? '', penales: penales ?? null, gana: !!x.winner };
  };
  let estado = st.completed ? 'final' : st.state === 'in' ? 'vivo' : 'programado';
  if (/POSTPONED|CANCEL|SUSPEND|ABANDON/.test(st.name)) estado = 'suspendido';
  return {
    id: e.id, liga: e.league?.slug ?? liga, torneo: LIGAS[e.league?.slug ?? liga]?.nombre ?? e.league?.name ?? '', fecha: e.date, hora: c.timeValid !== false && e.timeValid !== false,
    estado, minuto: (c.status ?? e.status).displayClock ?? '', local: lado('home'), visita: lado('away'),
  };
}

// La Premier publica un horario provisorio igual para casi toda la fecha: se avisa que falta confirmarlo.
function sinHoraProvisoria(lista) {
  const cuenta = new Map();
  for (const m of lista) cuenta.set(m.fecha, (cuenta.get(m.fecha) ?? 0) + 1);
  for (const m of lista) if (cuenta.get(m.fecha) >= 8 && new Date(m.fecha) - Date.now() > 30 * 1440 * MINUTO) m.hora = false;
  return lista;
}

const mes = (suma) => {
  const [a, m] = new Date().toLocaleDateString('en-CA', { timeZone: ZONA }).split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1 + suma, 1));
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const porFecha = (a, b) => a.fecha.localeCompare(b.fecha);
export const pendiente = (m) => m.estado === 'vivo' || (m.estado === 'programado' && new Date(m.fecha) > Date.now() - 180 * MINUTO);

// Partidos de la liga, del mes pasado al siguiente; en receso avanza hasta encontrar la próxima fecha.
export async function partidos(liga) {
  const de = (n) => pedir(`site/v2/sports/soccer/${liga}/scoreboard?dates=${mes(n)}&limit=200&lang=es&region=cl`, n < 0 ? 720 : n === 0 ? 2 : 60,
    (d) => sinHoraProvisoria((d.events ?? []).map((e) => partido(e, liga))));
  const partes = await Promise.all([de(-1), de(0), de(1)]);
  for (let n = 2; n <= 3 && !partes.some((p) => p.datos.some(pendiente)); n++) partes.push(await de(n));
  const unicos = new Map(partes.flatMap((p) => p.datos).map((m) => [m.id, m]));
  return { t: Math.min(...partes.map((p) => p.t)), viejo: partes.some((p) => p.viejo), datos: [...unicos.values()].sort(porFecha) };
}

// Todos los torneos de un equipo.
const agenda = (id, futuros) => pedir(`site/v2/sports/soccer/all/teams/${id}/schedule?lang=es&region=cl${futuros ? '&fixture=true' : ''}`, 5,
  (d) => (d.events ?? []).map((e) => partido(e)));
export async function proximos(id) {
  const r = await agenda(id, true);
  return { ...r, datos: r.datos.filter(pendiente).sort(porFecha) };
}
export async function resultados(id) {
  const r = await agenda(id, false);
  return { ...r, datos: r.datos.filter((m) => m.estado === 'final').sort(porFecha).reverse() };
}

export const plantel = (liga, id) => pedir(`site/v2/sports/soccer/${liga}/teams/${id}/roster?lang=es&region=cl`, 60, (d) => d.athletes.map((a) => {
  const s = Object.fromEntries((a.statistics?.splits?.categories ?? []).flatMap((c) => c.stats).map((x) => [x.name, x.value]));
  return { id: a.id, nombre: a.displayName, pj: s.appearances ?? 0, goles: s.totalGoals ?? 0, asistencias: s.goalAssists ?? 0, lesion: (a.injuries ?? []).length > 0 };
}));

export const goleadores = (liga) => pedir(`site/v2/sports/soccer/${liga}/statistics?lang=es&region=cl`, 60, (d) => (d.stats.find((s) => s.name === 'goalsLeaders')?.leaders ?? [])
  .slice(0, 10).map((x) => ({ id: x.athlete.id, nombre: x.athlete.displayName, equipo: x.athlete.team?.displayName ?? '', goles: x.value })));

export const noticias = (equipo) => pedir(`site/v2/sports/soccer/all/news?team=${equipo}&limit=25&lang=es&region=cl`, 30, (d) => (d.articles ?? []).map((a) => ({
  titulo: a.headline, bajada: a.description ?? '', fecha: a.published, url: a.links?.web?.href ?? '',
  jugadores: (a.categories ?? []).filter((c) => c.type === 'athlete').map((c) => String(c.athleteId)),
})).sort((a, b) => b.fecha.localeCompare(a.fecha)));

// Cómo le fue a un jugador en un partido; null si no fue citado.
export const actuacion = (m, jugador) => pedir(`site/v2/sports/soccer/${m.liga}/summary?event=${m.id}&lang=es&region=cl`, 360, (d) => Object.fromEntries(
  (d.rosters ?? []).flatMap((r) => r.roster ?? []).map((p) => {
    const s = Object.fromEntries((p.stats ?? []).map((x) => [x.name, x.value]));
    return [p.athlete.id, { titular: !!p.starter, entro: !!p.subbedIn, goles: s.totalGoals ?? 0, asistencias: s.goalAssists ?? 0 }];
  }),
)).then((r) => r.datos[jugador] ?? null);

export const noticiasDe = (lista, j) => {
  const apellido = j.nombre.split(' ').find((p) => sinTildes(p) === j.alias[0]) ?? j.nombre;
  return lista.filter((n) => n.titulo.includes(apellido) || (n.jugadores.includes(j.id) && n.jugadores.length <= 3));
};

// ---- Textos para leer y escuchar ----

const diaDe = (d) => d.toLocaleDateString('en-CA', { timeZone: ZONA });
export function cuando(m, corto = false) {
  const f = new Date(m.fecha);
  if (m.estado === 'vivo') return 'ahora mismo';
  const dias = Math.round((new Date(diaDe(f)) - new Date(diaDe(new Date()))) / (1440 * MINUTO));
  const dia = { 0: 'hoy', 1: 'mañana', '-1': 'ayer' }[dias] ?? (corto
    ? f.toLocaleDateString('es-CL', { timeZone: ZONA, weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '')
    : `el ${f.toLocaleDateString('es-CL', { timeZone: ZONA, weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '')}`);
  if (m.estado !== 'programado') return dia;
  const hora = f.toLocaleTimeString('es-CL', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  if (corto) return `${dia}, ${m.hora ? hora : 'hora por confirmar'}`;
  return m.hora ? `${dia} a las ${hora}` : `${dia}, con hora por confirmar`;
}

const plural = (n, uno, varios) => (n === 1 ? `un ${uno}` : `${n} ${varios}`);
const rival = (m, id) => (m.local.id === id ? { yo: m.local, otro: m.visita, casa: true } : { yo: m.visita, otro: m.local, casa: false });

export function textoProximo(m, id, nombre) {
  if (!m) return `${nombre} todavía no tiene un próximo partido con fecha publicada.`;
  const { yo, otro, casa } = rival(m, id);
  if (m.estado === 'vivo') return `${nombre} está jugando ahora con ${otro.nombre}. Va ${yo.goles} a ${otro.goles}.`;
  return `${nombre} juega ${cuando(m)} contra ${otro.nombre}, de ${casa ? 'local' : 'visita'}, por ${m.torneo}.`;
}

export function textoResultado(m, id, nombre) {
  if (!m) return '';
  const { yo, otro } = rival(m, id);
  const penales = yo.penales != null && otro.penales != null ? ` En penales, ${yo.penales} a ${otro.penales}.` : '';
  const que = Number(yo.goles) > Number(otro.goles) ? 'ganó' : Number(yo.goles) < Number(otro.goles) ? 'perdió' : 'empató';
  return `${nombre} ${que} ${yo.goles} a ${otro.goles} con ${otro.nombre}, ${cuando(m)}.${penales}`;
}

const ORDINALES = ['primero', 'segundo', 'tercero', 'cuarto', 'quinto', 'sexto', 'séptimo', 'octavo', 'noveno', 'décimo'];

// Situación en la tabla: ventaja del puntero, distancia a la salvación o al primer lugar.
export function textoPosicion(filas, id, liga) {
  const i = filas.findIndex((f) => f.id === id);
  if (i < 0) return '';
  const f = filas[i];
  const { de, descienden } = LIGAS[liga];
  const total = (filas.length - 1) * 2;
  const fin = filas.every((x) => x.pj >= total);
  const pts = (n) => plural(n, 'punto', 'puntos');
  const inicio = `${f.nombre} ${fin ? 'terminó' : 'va'} ${i === 0 ? 'primero' : i === filas.length - 1 ? 'último' : ORDINALES[i] ?? `en el lugar ${f.pos}`} ${de} con ${pts(f.pts)}`;
  const corte = filas.length - descienden;
  if (i === 0) {
    const d = f.pts - filas[1].pts;
    return `${inicio}, ${d ? `${pts(d)} más que ${filas[1].nombre}` : `los mismos que ${filas[1].nombre}`}.`;
  }
  if (i >= corte) {
    const d = filas[corte - 1].pts - f.pts;
    if (fin) return `${inicio} y descendió.`;
    return `${inicio}. Está en zona de descenso, ${d ? `a ${pts(d)} de ${filas[corte - 1].nombre}, el último que se salva` : `con los mismos puntos que ${filas[corte - 1].nombre}, el último que se salva`}. Le quedan ${plural(total - f.pj, 'partido', 'partidos')}.`;
  }
  const abajo = f.pts - filas[corte].pts;
  if (!fin && abajo <= 6) return `${inicio}. Está ${abajo ? `a solo ${pts(abajo)}` : 'con los mismos puntos'} de la zona de descenso.`;
  return `${inicio}, a ${pts(filas[0].pts - f.pts)} de ${filas[0].nombre}.`;
}

export async function textoJugador(j) {
  const [plan, res, prox] = await Promise.all([plantel(j.liga, j.equipo), resultados(j.equipo), proximos(j.equipo)]);
  const p = plan.datos.find((x) => x.id === j.id);
  if (!p) return `${j.nombre} ya no aparece en el plantel de ${j.club}. Puede haber cambiado de club.`;
  const ultimo = res.datos[0];
  const jugo = ultimo ? await actuacion(ultimo, j.id).catch(() => undefined) : undefined;
  const hizo = [];
  if (jugo?.goles) hizo.push(plural(jugo.goles, 'gol', 'goles'));
  if (jugo?.asistencias) hizo.push(jugo.asistencias === 1 ? 'una asistencia' : `${jugo.asistencias} asistencias`);
  let forma = '';
  if (jugo === null) forma = 'No fue citado en ese partido.';
  else if (jugo) forma = `${jugo.titular ? 'Fue titular' : jugo.entro ? 'Entró desde la banca' : 'Se quedó en la banca'}${hizo.length ? ` y sumó ${hizo.join(' y ')}` : ''}.`;
  return [
    `${j.nombre} lleva ${plural(p.goles, 'gol', 'goles')} y ${p.asistencias === 1 ? 'una asistencia' : `${p.asistencias} asistencias`} en ${plural(p.pj, 'partido', 'partidos')} ${LIGAS[j.liga].de}.`,
    textoResultado(ultimo, j.equipo, j.club), forma, textoProximo(prox.datos[0], j.equipo, j.club),
  ].filter(Boolean).join(' ');
}

const titulares = (lista, nombre) => (lista.length
  ? `Titulares de ESPN sobre ${nombre}: ${lista.slice(0, 3).map((n) => n.titulo.replace(/[.\s]+$/, '')).join('. ')}.`
  : `No encontré noticias recientes sobre ${nombre} en ESPN.`);

export async function textoEquipo(eq) {
  const [t, res, prox] = await Promise.all([tabla(eq.liga), resultados(eq.id), proximos(eq.id)]);
  return [textoPosicion(t.datos, eq.id, eq.liga), textoResultado(res.datos[0], eq.id, eq.nombre), textoProximo(prox.datos[0], eq.id, eq.nombre)].filter(Boolean).join(' ');
}

export async function textoLiga(liga) {
  const { datos } = await tabla(liga);
  const fila = (f) => `${f.nombre}, ${f.pts}`;
  const abajo = datos.slice(-LIGAS[liga].descienden).map((f) => f.nombre);
  const mios = EQUIPOS.filter((e) => e.liga === liga && datos.findIndex((f) => f.id === e.id) >= 4).map((e) => textoPosicion(datos, e.id, liga));
  return `Así va la tabla ${LIGAS[liga].de}. ${datos.slice(0, 4).map(fila).join('. ')} puntos. En zona de descenso: ${abajo.slice(0, -1).join(', ')} y ${abajo.at(-1)}. ${mios.join(' ')}`.trim();
}

async function textoPartidos(liga) {
  const lista = (await partidos(liga)).datos.filter(pendiente).slice(0, 5);
  if (!lista.length) return `${LIGAS[liga].nombre} no tiene próximos partidos con fecha publicada.`;
  return `Lo que viene en ${LIGAS[liga].nombre}: ${lista.map((m) => `${m.local.nombre} con ${m.visita.nombre}, ${cuando(m)}`).join('. ')}.`;
}

export async function textoGeneral() {
  const partes = await Promise.allSettled([
    textoEquipo(EQUIPOS[0]), textoJugador(JUGADORES[0]), textoEquipo(EQUIPOS[1]),
    ...EQUIPOS.slice(2).map(async (e) => textoPosicion((await tabla(e.liga)).datos, e.id, e.liga)),
  ]);
  const textos = partes.filter((p) => p.status === 'fulfilled').map((p) => p.value);
  if (!textos.length) throw partes[0].reason;
  return textos.join(' ');
}

const sinTildes = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const tiene = (texto, frase) => ` ${texto} `.includes(` ${frase} `);
const DE_FUTBOL = /\b(futbol|jueg\w+|jug(o|ar|aron|ando)|partidos?|tabla|posicion(es)?|puntos|puntero|lider|descenso|desciend\w+|gol(es)?|goleador(es)?|gan(o|aron)|perdio|empato|resultados?|le toca|cuanto (?:va|salio|quedo)|que (?:lugar|puesto)|como (va|van|salio|quedo|termino|le fue))\b/;
const APODOS = { madrid: '86', barca: '83', barsa: '83', atletico: '1068', city: '382', real: '86', united: '360', tottenham: '367', wolves: '380', catolica: '885', 'la uc': '885', 'la catolica': '885' };

// Si pregunta por fútbol y se sabe de quién, sin salir a buscar los datos.
export const esFutbol = (dicho) => { const t = sinTildes(dicho); return DE_FUTBOL.test(t) && (JUGADORES.some((j) => j.alias.some((a) => tiene(t, a))) || EQUIPOS.some((e) => e.alias.some((a) => tiene(t, a))) || Object.keys(APODOS).some((a) => tiene(t, a))); };

async function equipoNombrado(t) {
  const conocido = EQUIPOS.find((e) => e.alias.some((a) => tiene(t, a)));
  if (conocido || !DE_FUTBOL.test(t)) return conocido ?? null;
  // «El real» a secas es el Madrid, pero no «el Real Betis» ni otro que no esté en la tabla.
  const otroReal = /\breal (?:betis|sociedad|oviedo|valladolid|zaragoza|mallorca|murcia|salt lake)\b/.test(t);
  const apodo = Object.keys(APODOS).find((a) => tiene(t, a) && !(a === 'real' && otroReal));
  const seguido = EQUIPOS.find((e) => e.id === APODOS[apodo]);
  const tablas = await Promise.allSettled(Object.keys(LIGAS).map(async (liga) => (await tabla(liga)).datos.map((f) => ({ id: f.id, liga, nombre: f.nombre }))));
  const todos = tablas.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  const largo = todos.filter((f) => tiene(t, sinTildes(f.nombre))).sort((a, b) => b.nombre.length - a.nombre.length)[0];
  if (largo) return largo;
  if (seguido) return seguido;
  if (apodo) return todos.find((f) => f.id === APODOS[apodo]) ?? null;
  const GENERICAS = /^(real|club|deportes?|deportivo|union|universidad|atletico|athletic|united|city|town|villa|palace|forest|hove|albion|unido)$/;
  return todos.find((f) => sinTildes(f.nombre).split(' ').some((p) => p.length > 3 && !GENERICAS.test(p) && tiene(t, p))) ?? null;
}

// Responde una pregunta hablada. Devuelve null si no es de fútbol, para que la app siga buscando qué hacer.
export async function resumenFutbol(dicho) {
  const t = sinTildes(dicho);
  const pide = (re) => re.test(t);
  try {
    const noticiasPedidas = pide(/\b(noticias?|novedades|que se sabe|que pasa con)\b/);
    const j = JUGADORES.find((x) => x.alias.some((a) => tiene(t, a)));
    if (j) return noticiasPedidas ? titulares(noticiasDe((await noticias(j.equipo)).datos, j), j.nombre) : await textoJugador(j);

    const eq = await equipoNombrado(t);
    if (eq) {
      if (tiene(t, 'azul azul')) return titulares((await noticias(eq.id)).datos.filter((n) => /azul azul|clark|cmf|sociedad anónima/i.test(`${n.titulo} ${n.bajada}`)), 'Azul Azul');
      if (noticiasPedidas) {
        const lista = (await noticias(eq.id)).datos;
        const alonso = pide(/\balonso\b/);
        return titulares(alonso ? lista.filter((n) => eq.busca.test(`${n.titulo} ${n.bajada}`)) : lista, alonso ? 'Xabi Alonso' : eq.nombre);
      }
      if (pide(/\b(cuando|le toca|contra quien|con quien|que dia|proxim\w+|a que hora|jueg\w+)\b/)) return textoProximo((await proximos(eq.id)).datos[0], eq.id, eq.nombre);
      if (pide(/\b((?:como|cuanto) (?:salio|quedo|termino|le fue)|resultados?|gan(o|aron)|perdio|empato|jugo|ultimo partido)\b/)) return textoResultado((await resultados(eq.id)).datos[0], eq.id, eq.nombre) || `No encontré resultados de ${eq.nombre}.`;
      if (pide(/\b(tabla|posicion|puntos|puntero|lider|descenso|desciend\w+|lugar)\b/)) return textoPosicion((await tabla(eq.liga)).datos, eq.id, eq.liga);
      return await textoEquipo(eq);
    }

    const liga = pide(/\bpremier\b/) ? 'eng.1'
      : pide(/\b(liga chilena|campeonato (chileno|nacional)|futbol chileno)\b/) ? 'chi.1'
        : pide(/\b(la liga|laliga|liga espanola|futbol espanol)\b/) ? 'esp.1' : null;
    if (pide(/\bgoleador(es)?\b/)) {
      const { datos } = await goleadores(liga ?? 'esp.1');
      return `Goleadores ${LIGAS[liga ?? 'esp.1'].de}: ${datos.slice(0, 5).map((g) => `${g.nombre}, ${g.goles}`).join('. ')}.`;
    }
    if (liga) return await (pide(/\b(partidos?|jueg\w+|cuando|proxim\w+)\b/) ? textoPartidos(liga) : textoLiga(liga));
    if (pide(/\b(partidos?|quien juega|juegan)\b/)) return (await Promise.all(EQUIPOS.slice(0, 2).map(async (e) => textoProximo((await proximos(e.id)).datos[0], e.id, e.nombre)))).join(' ');
    if (pide(/\bdescenso\b/)) return textoPosicion((await tabla('eng.1')).datos, '360', 'eng.1');
    if (pide(/\b(futbol|tabla de posiciones)\b/)) return await textoGeneral();
    return null;
  } catch (err) {
    console.error(err);
    return 'No pude conseguir los datos de fútbol. Revisa la señal e inténtalo de nuevo.';
  }
}
