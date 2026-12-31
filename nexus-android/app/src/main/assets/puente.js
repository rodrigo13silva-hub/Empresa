// Se inyecta antes de que cargue la página. Entrega lo que el navegador interno de Android no trae
// (voz, dictado, compartir, controles de música) y el motor de voz nativo, que oye con la pantalla apagada.
(() => {
  const puente = window.NexusPuente;
  if (!puente || window !== window.top || window.NexusApp) return;
  const CONFIG = '__CONFIG__';
  const enviar = (t, datos = {}) => puente.postMessage(JSON.stringify({ t, ...datos }));
  const definir = (dueno, nombre, value) => Object.defineProperty(dueno, nombre, { value, configurable: true, writable: true });
  const recibir = {};
  const esperas = new Map();
  let serie = 0;
  const pedir = (t, datos) => new Promise((resolve, reject) => {
    const id = ++serie;
    esperas.set(id, { resolve, reject });
    enviar(t, { ...datos, id });
  });
  recibir.respuesta = ({ id, error, nombre, valor }) => {
    const e = esperas.get(id);
    esperas.delete(id);
    if (error) e?.reject(Object.assign(new Error(error), nombre && { name: nombre })); else e?.resolve(valor);
  };
  puente.onmessage = (e) => { const m = JSON.parse(e.data); recibir[m.t]?.(m); };

  // --- Voz del teléfono ---
  const synth = new EventTarget();
  const dichas = new Map();
  let voces = [];
  recibir.voces = (m) => { voces = m.voces; synth.dispatchEvent(new Event('voiceschanged')); };
  recibir.hablado = ({ id }) => { const u = dichas.get(id); dichas.delete(id); u?.onend?.(new Event('end')); };
  Object.assign(synth, {
    getVoices: () => voces,
    speak(u) {
      const id = ++serie;
      dichas.set(id, u);
      enviar('hablar', { id, texto: u.text, voz: u.voice?.voiceURI ?? '', lengua: u.lang, ritmo: u.rate, tono: u.pitch });
    },
    cancel() {
      const antes = [...dichas.values()];
      dichas.clear();
      enviar('callar');
      antes.forEach((u) => u.onerror?.(new Event('error')));
    },
  });
  definir(window, 'speechSynthesis', synth);
  definir(window, 'SpeechSynthesisUtterance', class { constructor(text) { Object.assign(this, { text, lang: 'es-CL', voice: null, rate: 1, pitch: 1, onend: null, onerror: null }); } });

  // --- Dictado del teléfono ---
  let dictando = null;
  recibir.dictado = ({ id, texto, error, fin }) => {
    if (dictando?.id !== id) return;
    const rec = dictando;
    if (texto) rec.onresult?.({ results: [[{ transcript: texto }]] });
    if (error) rec.onerror?.({ error });
    if (fin) { dictando = null; rec.onend?.(); }
  };
  const Dictado = CONFIG.dictado ? class {
    start() { dictando?.abort(); this.id = ++serie; dictando = this; enviar('dictar', { id: this.id, lengua: this.lang || 'es-CL', parcial: !!this.interimResults }); }
    abort() { if (dictando !== this) return; enviar('dictar-fin'); dictando = null; this.onend?.(); }
    stop() { this.abort(); }
  } : undefined;
  definir(window, 'SpeechRecognition', Dictado);
  definir(window, 'webkitSpeechRecognition', Dictado);

  // --- Pantalla, portapapeles y compartir ---
  definir(navigator, 'wakeLock', { request: async () => { enviar('despierta', { si: true }); return { release: async () => enviar('despierta', { si: false }) }; } });
  definir(navigator, 'clipboard', { writeText: async (texto) => enviar('copiar', { texto: String(texto) }) });
  definir(navigator, 'canShare', (d) => d?.files?.length === 1);
  definir(navigator, 'share', async ({ files: [file] }) => {
    const datos = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result.slice(r.result.indexOf(',') + 1));
      r.onerror = () => reject(r.error);
      r.readAsDataURL(file);
    });
    return pedir('compartir', { nombre: file.name, tipo: file.type, datos });
  });

  // --- Controles de música en la notificación, el auto y los audífonos ---
  const acciones = {};
  let pista = null;
  const sesion = {
    playbackState: 'none',
    get metadata() { return pista; },
    set metadata(m) { pista = m; enviar('pista', { titulo: m?.title ?? '', lista: m?.artist ?? '' }); },
    setActionHandler(nombre, fn) { acciones[nombre] = fn; },
    setPositionState() {},
  };
  definir(window, 'MediaMetadata', class { constructor(d) { Object.assign(this, d); } });
  definir(navigator, 'mediaSession', sesion);
  recibir.accion = ({ nombre, segundo }) => acciones[nombre]?.({ action: nombre, seekTime: segundo });
  const estado = (e) => {
    const a = e.target;
    if (a.id !== 'audio') return;
    enviar('sonando', { si: !a.paused && !a.ended, en: a.currentTime || 0, total: Number.isFinite(a.duration) ? a.duration : 0, ritmo: a.playbackRate });
  };
  ['play', 'playing', 'pause', 'seeked', 'ratechange', 'emptied'].forEach((n) => document.addEventListener(n, estado, true));

  // Temperatura de la batería en grados, o null si el teléfono no la informa.
  let grados = null;
  recibir.temperatura = (m) => { grados = m.grados; };
  window.nexusTemperatura = () => grados;

  // La música de otra app: { suena }.
  let otra = null;
  recibir.otra = (m) => { otra = m; window.dispatchEvent(new Event('nexusotra')); };

  // --- Motor de voz nativo ---
  let oyente = null;
  recibir.oido = ({ id, texto, parcial }) => { if (oyente?.id === id) (parcial ? oyente.onPartial : oyente.onText)?.(texto); };
  recibir.sordo = ({ id }) => { if (oyente?.id === id) { const { onEnd } = oyente; oyente = null; onEnd?.(); } };
  const enConducir = () => /^#conducir(?:\/|$)/.test(location.hash);
  let acompana = false;
  let siempre = false; // Atento también fuera de Conducir y con la app cerrada.
  const acompanar = (si) => { if (acompana !== si) { acompana = si; enviar('acompanar', { si }); } };
  window.addEventListener('hashchange', () => { if (!enConducir() && !siempre) acompanar(false); });

  let alAvanzar = null;
  recibir['voz-avance'] = ({ parte }) => alAvanzar?.(parte);

  let alBajar = null;
  recibir['diario-avance'] = ({ parte }) => alBajar?.(parte);
  recibir['diario-frase'] = ({ frase }) => window.dispatchEvent(new CustomEvent('nexusfrase', { detail: frase }));
  recibir.diario = ({ estado: detail }) => window.dispatchEvent(new CustomEvent('nexusdiario', { detail }));

  window.NexusApp = {
    version: CONFIG.version,
    fondo: false, // La app no está a la vista, aunque siga oyendo.
    abrir: (url, app = '') => enviar('abrir', { url, app }), // Con la app a la vista abre de inmediato; si no, deja un aviso para tocar.
    apps: () => pedir('apps', {}), // Las instaladas que se pueden abrir: [{ id, name }].
    abrirApp: (id, nombre) => enviar('abrir-app', { id, nombre }),
    // Que quede oyendo su nombre con la app cerrada. Tiene que pedirse con la app a la vista.
    siempre: (si) => { if (siempre === si) return; siempre = si; enviar('siempre', { si }); if (!si && !enConducir()) acompanar(false); },
    dictando: () => !!dictando,
    bloqueado: () => pedir('bloqueado', {}), // Si el teléfono está bloqueado con clave o huella.
    bateria: () => enviar('bateria'), // Abre los ajustes de la app, donde se quita la restricción de batería.
    otra: () => otra,
    mandarOtra: (accion) => enviar('otra-mando', { accion }), // seguir, pausar, siguiente o anterior
    // Voces naturales que se calculan en el teléfono. null si no tiene con qué.
    voz: CONFIG.vozPropia ? {
      descargar: (avance) => { alAvanzar = avance; return pedir('voz-descargar', {}).finally(() => { alAvanzar = null; }); }, // Entrega segundos de cálculo por segundo hablado.
      cargar: () => enviar('voz-cargar'),
      adelantar: (texto, voz, ritmo) => enviar('voz-adelantar', { texto, voz, ritmo }),
      borrar: () => enviar('voz-borrar'),
    } : null,
    // Lo que se dice durante el día, escrito dentro del teléfono. null si no tiene con qué.
    diario: CONFIG.diario ? {
      pedir: (que, datos = {}) => pedir('diario', { ...datos, que }),
      descargar: (avance) => { alBajar = avance; return pedir('diario', { que: 'descargar' }).finally(() => { alBajar = null; }); },
    } : null,
    motor: {
      cargar: () => pedir('motor', {}),
      async escuchar({ phrases, onText, onPartial, signal, saver = false, onEnd }) {
        signal.throwIfAborted();
        if (enConducir() || siempre) acompanar(true);
        const id = ++serie;
        oyente = { id, onText, onPartial, onEnd };
        signal.addEventListener('abort', () => { if (oyente?.id === id) oyente = null; enviar('oir-fin', { oye: id }); }, { once: true });
        await new Promise((resolve, reject) => {
          esperas.set(id, { resolve, reject });
          enviar('oir', { id, frases: phrases ? JSON.stringify([...phrases, '[unk]']) : '', ahorro: saver });
        });
      },
    },
  };
  recibir.fondo = ({ si }) => { window.NexusApp.fondo = si; window.dispatchEvent(new Event('nexusfondo')); };
  const guardar = () => { acciones.pause?.(); if (enConducir()) location.hash = 'hoy'; };
  recibir.terminar = () => { siempre = false; acompana = false; guardar(); window.dispatchEvent(new Event('nexusterminar')); };
  recibir.cerrada = guardar; // La persona cerró la app, pero Nexus sigue atento.

  // Las barras del teléfono toman el color de la pantalla.
  document.addEventListener('DOMContentLoaded', () => {
    const pintar = () => { const c = getComputedStyle(document.body).backgroundColor.match(/\d+/g); if (c) enviar('color', { rgb: c.slice(0, 3).map(Number) }); };
    new MutationObserver(pintar).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', pintar);
    window.addEventListener('load', pintar);
  });
  enviar('hola');
})();
