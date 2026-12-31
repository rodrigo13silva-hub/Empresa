// Se inyecta antes de que cargue la página de Nexus. La voz y el oído los pone el programa de Windows.
(() => {
  if (window !== window.top || window.NexusPC) return;
  const enviar = (t, datos = {}) => window.chrome.webview.postMessage(JSON.stringify({ t, ...datos }));
  const definir = (dueno, nombre, value) => Object.defineProperty(dueno, nombre, { value, configurable: true, writable: true });
  let serie = 0;
  const dichas = new Map();
  const synth = new EventTarget();
  Object.assign(synth, {
    getVoices: () => [{ voiceURI: 'nexus:9', name: 'Nexus', lang: 'es', localService: true, default: true }],
    speak(u) { const id = ++serie; dichas.set(id, u); enviar('hablar', { id, texto: u.text, ritmo: u.rate }); },
    cancel() { const antes = [...dichas.values()]; dichas.clear(); if (antes.length) enviar('callar'); antes.forEach((u) => u.onerror?.(new Event('error'))); },
  });
  definir(window, 'speechSynthesis', synth);
  definir(window, 'SpeechSynthesisUtterance', class { constructor(text) { Object.assign(this, { text, lang: 'es', voice: null, rate: 1, pitch: 1, onend: null, onerror: null }); } });

  let dictando = null;
  const Dictado = class {
    start() { dictando?.abort(); this.id = ++serie; dictando = this; enviar('dictar', { id: this.id, suelta: !!this.suelta }); }
    abort() { if (dictando !== this) return; dictando = null; enviar('dictar-fin', { id: this.id }); this.onend?.(); }
    stop() { this.abort(); }
  };
  definir(window, 'SpeechRecognition', Dictado);
  definir(window, 'webkitSpeechRecognition', Dictado);

  // El Claude de la persona, para buscar en la web. Cada pedido espera su respuesta.
  const pedidos = new Map();
  const claude = (que, datos) => new Promise((listo) => { const id = ++serie; pedidos.set(id, listo); enviar('claude', { id, que, ...datos }); });

  // Si se puede hablar sin interrumpir: nadie dicta, no hay una pregunta esperando respuesta y no suena nada.
  const libre = () => new Promise((listo) => { const id = ++serie; pedidos.set(id, listo); enviar('libre', { id }); });

  // El resumen diario que quedó en este computador, y la clave para abrir el publicado.
  const boletin = () => new Promise((listo) => { const id = ++serie; pedidos.set(id, listo); enviar('boletin', { id }); });

  const recibir = {
    boletin({ id, r }) { pedidos.get(id)?.(r); pedidos.delete(id); },
    libre({ id, r }) { pedidos.get(id)?.(r); pedidos.delete(id); },
    claude({ id, r }) { pedidos.get(id)?.(r); pedidos.delete(id); },
    hablado({ id }) { const u = dichas.get(id); dichas.delete(id); u?.onend?.(new Event('end')); },
    dictado({ id, texto }) {
      if (dictando?.id !== id) return;
      const rec = dictando;
      dictando = null;
      if (texto) rec.onresult?.({ results: [[{ transcript: texto }]] });
      rec.onend?.();
    },
    // Lo que no es del computador lo responde Nexus con lo que sabe. terminada: la página lo tomó y ya respondió.
    async preguntar({ id, texto }) {
      const antes = location.hash;
      const detail = { text: texto };
      const e = new CustomEvent('nexusorden', { detail, cancelable: true });
      window.dispatchEvent(e);
      if (!e.defaultPrevented) { enviar('respondida', { id, tomada: false }); return; }
      try { await detail.done; } catch { /* la página ya lo dijo */ }
      enviar('respondida', { id, tomada: true, ver: location.hash !== antes });
    },
    conocer({ id, texto }) {
      const detail = { text: texto, que: '' };
      window.dispatchEvent(new CustomEvent('nexusconoce', { detail }));
      enviar('conoce', { id, que: detail.que });
    },
    ir({ texto }) { location.hash = texto; },
    async clientes({ id, texto }) {
      const detail = JSON.parse(texto);
      const e = new CustomEvent('nexusclientes', { detail, cancelable: true });
      window.dispatchEvent(e);
      let r = null;
      if (e.defaultPrevented) { try { r = await detail.done; } catch { /* se avisa que no se pudo */ } }
      enviar('clientes', { id, r });
    },
    async celular({ id, texto }) {
      const detail = { text: texto };
      const e = new CustomEvent('nexuscelular', { detail, cancelable: true });
      window.dispatchEvent(e);
      let r = 'sin-pagina';
      if (e.defaultPrevented) { try { r = await detail.done; } catch { r = 'error'; } }
      enviar('celular', { id, r });
    },
  };
  window.chrome.webview.addEventListener('message', ({ data }) => { recibir[data.t]?.(data); });
  window.addEventListener('nexusduda', (e) => enviar('duda', { texto: String(e.detail) }));
  // Lo que no supo el celular, cuando está vinculado.
  window.addEventListener('nexusdudas', (e) => enviar('dudas', { lista: e.detail }));
  // Lo que la persona ha contado de sí misma, para conversar con Claude sabiéndolo.
  window.addEventListener('nexuspersona', (e) => enviar('persona', { texto: String(e.detail) }));
  window.NexusPC = { version: 7, libre, boletin, adelantar: (texto, ritmo) => enviar('adelantar', { texto, ritmo }), claude: { estado: () => claude('estado'), buscar: (pedido, forma) => claude('buscar', { pedido, forma }), entender: (instrucciones, pedido, forma) => claude('entender', { instrucciones, pedido, forma }), contar: (instrucciones, pedido, forma) => claude('contar', { instrucciones, pedido, forma }), preparar: () => claude('preparar'), cancelar: () => claude('cancelar') } };
})();
