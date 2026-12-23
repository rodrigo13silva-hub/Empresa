import {
  cuando, EQUIPOS, goleadores, JUGADORES, LIGAS, noticias, noticiasDe, partidos, pendiente, plantel, proximos, resultados,
  tabla, textoEquipo, textoGeneral, textoJugador, textoLiga, textoPosicion,
} from './futbol-datos.js';
import { goBack, h, icon } from './ui.js';
import { speak } from './voice.js';

const FUENTE = 'Datos de ESPN. Horas de Chile.';

// Botón que lee en voz alta, frase por frase; otro toque lo detiene.
function botonEscuchar(obtener, signal) {
  let voz = null;
  const b = h('button', { class: 'btn', onclick: tocar }, icon('play'), 'Escuchar');
  const pinta = (ic, texto) => b.replaceChildren(icon(ic), texto);
  async function tocar() {
    if (voz) { voz.abort(); return; }
    const mia = new AbortController();
    voz = mia;
    signal.addEventListener('abort', () => mia.abort(), { signal: mia.signal });
    mia.signal.addEventListener('abort', () => { voz = null; pinta('play', 'Escuchar'); });
    pinta('pause', 'Detener');
    let texto;
    try { texto = await obtener(); } catch { texto = 'No pude conseguir los datos de fútbol. Revisa la señal e inténtalo de nuevo.'; }
    for (const frase of texto.match(/[^.]+(?:\.|$)/g) ?? []) {
      if (mia.signal.aborted) break;
      if (frase.trim()) await speak(frase.trim(), mia.signal);
    }
    mia.abort();
  }
  return b;
}

// Muestra la sección de inmediato y la llena cuando llegan los datos.
function carga(signal, obtener, dibujar) {
  const caja = h('div', {}, h('p', { class: 'hint', role: 'status' }, 'Cargando…'));
  const intenta = async () => {
    try {
      const contenido = await dibujar(await obtener());
      if (!signal.aborted) caja.replaceChildren(...[contenido].flat().filter(Boolean));
    } catch (err) {
      console.error(err);
      if (signal.aborted) return;
      caja.replaceChildren(h('p', { class: 'hint' }, 'No se pudieron cargar estos datos. Revisa tu conexión.'),
        h('button', { class: 'btn quiet', onclick: () => { caja.replaceChildren(h('p', { class: 'hint' }, 'Cargando…')); intenta(); } }, 'Reintentar'));
    }
  };
  intenta();
  return caja;
}

const vigencia = (r) => (r.viejo
  ? h('p', { class: 'fb-aviso' }, `Sin conexión con la fuente. Datos guardados el ${new Date(r.t).toLocaleString('es-CL', { timeZone: 'America/Santiago', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}.`)
  : null);

const enlaceEquipo = (liga, equipo) => (LIGAS[liga] ? `#futbol/${liga}/${equipo}` : null);
const encabezado = (titulo, volver, escuchar) => [
  h('header', { class: 'top' }, volver && h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack(volver) }, icon('back')), h('h1', {}, titulo)),
  escuchar && h('div', { class: 'actions' }, escuchar),
];

function filaPartido(m, conTorneo = false) {
  const marca = m.estado === 'final' || m.estado === 'vivo';
  const lado = (x) => {
    const contenido = [h('span', {}, x.nombre), marca && h('b', {}, x.penales != null ? `${x.goles} (${x.penales})` : x.goles)];
    const destino = enlaceEquipo(m.liga, x.id);
    return destino ? h('a', { class: 'fb-lado', href: destino }, contenido) : h('div', { class: 'fb-lado' }, contenido);
  };
  const estado = m.estado === 'vivo' ? `En vivo, ${m.minuto}` : m.estado === 'suspendido' ? 'Suspendido o postergado' : cuando(m, true);
  return h('li', { class: `fb-partido${m.estado === 'vivo' ? ' vivo' : ''}` },
    h('p', { class: 'fb-cuando' }, estado, conTorneo && m.torneo ? `, ${m.torneo}` : ''), lado(m.local), lado(m.visita));
}

const filaNoticia = (n) => h('li', { class: 'row' }, h('a', { class: 'row-main', href: /^https:\/\//.test(n.url) ? n.url : null, target: '_blank', rel: 'noopener noreferrer' },
  h('strong', {}, n.titulo), h('span', {}, new Date(n.fecha).toLocaleDateString('es-CL', { timeZone: 'America/Santiago', day: 'numeric', month: 'long' }))));
const listaNoticias = (lista, vacio) => (lista.length ? h('ul', { class: 'rows' }, lista.slice(0, 6).map(filaNoticia)) : h('p', { class: 'hint' }, vacio));

function inicio({ signal }) {
  const madrid = EQUIPOS[0];
  const filaSeguida = (href, nombre, obtener) => {
    const detalle = h('span', {}, 'Cargando…');
    obtener().then((t) => { detalle.textContent = t; }, () => { detalle.textContent = 'Sin datos por ahora.'; });
    return h('li', { class: 'row' }, h('a', { class: 'row-main', href }, h('strong', {}, nombre), detalle));
  };
  return h('div', { class: 'page' },
    encabezado('Fútbol', null, botonEscuchar(textoGeneral, signal)),
    carga(signal, () => proximos(madrid.id), (r) => {
      const m = r.datos[0];
      return [vigencia(r), h('a', { class: 'sign', href: enlaceEquipo(madrid.liga, madrid.id) }, h('span', {},
        h('span', {}, m ? `Próximo del Real Madrid, ${m.torneo}` : 'Real Madrid'),
        h('strong', {}, m ? `${m.local.nombre} – ${m.visita.nombre}` : 'Sin próximo partido publicado'),
        m && h('span', {}, cuando(m))))];
    }),
    h('h2', {}, 'Tablas y programación'),
    h('nav', { class: 'fb-ligas', 'aria-label': 'Ligas' }, Object.entries(LIGAS).map(([id, l]) => h('a', { class: 'btn quiet', href: `#futbol/${id}` }, l.nombre))),
    h('h2', {}, 'Equipos que sigues'),
    h('ul', { class: 'rows' }, EQUIPOS.map((e) => filaSeguida(enlaceEquipo(e.liga, e.id), e.nombre, async () => textoPosicion((await tabla(e.liga)).datos, e.id, e.liga)))),
    h('h2', {}, 'Jugadores que sigues'),
    h('ul', { class: 'rows' }, JUGADORES.map((j) => filaSeguida(`#futbol/jugador/${j.id}`, j.nombre, async () => {
      const p = (await plantel(j.liga, j.equipo)).datos.find((x) => x.id === j.id);
      return p ? `${j.club}. ${p.goles} goles y ${p.asistencias} asistencias en ${p.pj} partidos ${LIGAS[j.liga].de}` : `Ya no aparece en ${j.club}`;
    }))),
    h('p', { class: 'hint fb-pie' }, FUENTE));
}

function vistaLiga(liga, { signal }) {
  const cuerpo = h('div', {});
  const pestanas = [['Tabla', verTabla], ['Partidos', verPartidos], ['Goleadores', verGoleadores]].map(([nombre, ver]) => h('button', {
    class: 'btn quiet', onclick: (e) => { pestanas.forEach((p) => p.setAttribute('aria-pressed', String(p === e.currentTarget))); cuerpo.replaceChildren(ver()); },
  }, nombre));

  function verTabla() {
    return carga(signal, () => Promise.all([tabla(liga), partidos(liga).catch(() => ({ datos: [] }))]), ([t, ps]) => {
      const siguiente = (id) => {
        const m = ps.datos.find((x) => pendiente(x) && (x.local.id === id || x.visita.id === id));
        if (!m) return 'Próximo partido sin fecha publicada';
        const casa = m.local.id === id;
        return `${cuando(m, true)}, ${casa ? 'recibe a' : 'visita a'} ${(casa ? m.visita : m.local).nombre}`;
      };
      const zonas = { champions: 'Champions', europa: 'Europa League', conference: 'Conference', descenso: 'Descenso' };
      const usadas = Object.keys(zonas).filter((z) => t.datos.some((f) => f.zona === z));
      return [vigencia(t),
        h('p', { class: 'fb-leyenda' }, usadas.map((z) => h('span', { class: `z-${z}` }, zonas[z]))),
        h('div', { class: 'fb-fila fb-titulos', 'aria-hidden': 'true' }, h('span'), h('span', {}, 'Equipo'), h('span', {}, 'PJ'), h('span', {}, 'DG'), h('span', {}, 'Pts')),
        h('ol', { class: 'fb-tabla' }, t.datos.map((f) => h('li', {}, h('a', {
          class: `fb-fila${f.zona ? ` z-${f.zona}` : ''}${EQUIPOS.some((e) => e.id === f.id) ? ' mio' : ''}`, href: enlaceEquipo(liga, f.id),
          'aria-label': `${f.pos}. ${f.nombre}, ${f.pts} puntos en ${f.pj} partidos. ${siguiente(f.id)}`,
        }, h('span', {}, String(f.pos)), h('span', {}, h('strong', {}, f.nombre), h('small', {}, siguiente(f.id))),
        h('span', {}, String(f.pj)), h('span', {}, f.dg > 0 ? `+${f.dg}` : String(f.dg)), h('b', {}, String(f.pts))))))];
    });
  }
  function verPartidos() {
    return carga(signal, () => partidos(liga), (r) => {
      const vienen = r.datos.filter(pendiente);
      const jugados = r.datos.filter((m) => m.estado === 'final').reverse();
      return [vigencia(r), h('h2', {}, 'Próximos'),
        vienen.length ? h('ul', {}, vienen.slice(0, 30).map((m) => filaPartido(m))) : h('p', { class: 'hint' }, 'Todavía no hay próximos partidos publicados.'),
        jugados.length ? h('h2', {}, 'Últimos resultados') : null, h('ul', {}, jugados.slice(0, 20).map((m) => filaPartido(m)))];
    });
  }
  function verGoleadores() {
    return carga(signal, () => goleadores(liga), (r) => [vigencia(r), r.datos.length ? h('ol', { class: 'rows' }, r.datos.map((g) => h('li', { class: 'row' },
      h('div', { class: 'row-main' }, h('strong', {}, g.nombre), h('span', {}, g.equipo)), h('b', { class: 'fb-num' }, String(g.goles)))))
      : h('p', { class: 'hint' }, 'Aún no hay goleadores publicados.')]);
  }
  pestanas.forEach((p, i) => p.setAttribute('aria-pressed', String(i === 0)));
  cuerpo.append(verTabla());
  return h('div', { class: 'page' }, encabezado(LIGAS[liga].nombre, 'futbol', botonEscuchar(() => textoLiga(liga), signal)),
    h('div', { class: 'fb-ligas' }, pestanas), cuerpo, h('p', { class: 'hint fb-pie' }, FUENTE));
}

async function vistaEquipo(liga, id, { signal }) {
  const seguido = EQUIPOS.find((e) => e.id === id);
  const nombre = seguido?.nombre ?? (await tabla(liga)).datos.find((f) => f.id === id)?.nombre ?? 'Equipo';
  const eq = { id, liga, nombre };
  return h('div', { class: 'page' }, encabezado(nombre, `futbol/${liga}`, botonEscuchar(() => textoEquipo(eq), signal)),
    carga(signal, () => tabla(liga), (r) => [vigencia(r), h('p', { class: 'meta' }, textoPosicion(r.datos, id, liga))]),
    h('h2', {}, 'Próximos partidos'),
    carga(signal, () => proximos(id), (r) => (r.datos.length ? h('ul', {}, r.datos.map((m) => filaPartido(m, true))) : h('p', { class: 'hint' }, 'Todavía no hay partidos publicados. Aparecerán aquí apenas se programen.'))),
    h('h2', {}, 'Últimos resultados'),
    carga(signal, () => resultados(id), (r) => h('ul', {}, r.datos.slice(0, 8).map((m) => filaPartido(m, true)))),
    h('h2', {}, `Destacados en ${LIGAS[liga].nombre}`),
    carga(signal, () => plantel(liga, id), (r) => {
      const mejores = r.datos.filter((p) => p.goles + p.asistencias > 0).sort((a, b) => b.goles - a.goles || b.asistencias - a.asistencias).slice(0, 6);
      return mejores.length ? h('ul', { class: 'rows' }, mejores.map((p) => h('li', { class: 'row' }, h('div', { class: 'row-main' },
        h('strong', {}, p.nombre), h('span', {}, `${p.goles} goles, ${p.asistencias} asistencias, ${p.pj} partidos`)))))
        : h('p', { class: 'hint' }, 'Sin estadísticas publicadas.');
    }),
    h('h2', {}, 'Noticias'),
    carga(signal, () => noticias(id), (r) => {
      const propias = seguido?.busca ? r.datos.filter((n) => seguido.busca.test(`${n.titulo} ${n.bajada}`)) : [];
      return listaNoticias([...propias, ...r.datos.filter((n) => !propias.includes(n))], 'Sin noticias recientes.');
    }),
    id === '4139' ? h('a', { class: 'btn quiet', href: 'https://news.google.com/search?q=%22Azul%20Azul%22&hl=es-419&gl=CL&ceid=CL:es-419', target: '_blank', rel: 'noopener noreferrer' }, 'Buscar más sobre Azul Azul') : null,
    h('p', { class: 'hint fb-pie' }, FUENTE));
}

function vistaJugador(j, { signal }) {
  return h('div', { class: 'page' }, encabezado(j.nombre, 'futbol', botonEscuchar(() => textoJugador(j), signal)),
    carga(signal, () => textoJugador(j), (t) => h('p', { class: 'fb-texto' }, t)),
    h('p', {}, h('a', { class: 'btn quiet', href: enlaceEquipo(j.liga, j.equipo) }, `Ver ${j.club}`)),
    h('h2', {}, 'Noticias'),
    carga(signal, () => noticias(j.equipo), (r) => listaNoticias(noticiasDe(r.datos, j), 'Sin noticias recientes que lo nombren.')),
    h('p', { class: 'hint fb-pie' }, FUENTE));
}

export async function futbolView({ id, arg, signal }) {
  const jugador = id === 'jugador' && JUGADORES.find((j) => j.id === arg);
  if (jugador) return vistaJugador(jugador, { signal });
  if (LIGAS[id]) return /^\d+$/.test(arg ?? '') ? vistaEquipo(id, arg, { signal }) : vistaLiga(id, { signal });
  return inicio({ signal });
}
