// Motor de voz propio: Vosk corriendo dentro del celular. No usa servidor, cuenta ni tokens.
import { VoskClient } from '../voz/vosk.js';

const RATE = 16000;
const MAX_WAITING = 12; // Si el celular no alcanza a procesar, se descarta audio en vez de acumular atraso.

// En la app de Android el motor corre fuera de la página, y por eso oye con la pantalla apagada.
const native = window.NexusApp?.motor;

export const canHandsFree = !!native || (!!navigator.mediaDevices?.getUserMedia && 'AudioWorkletNode' in window && 'WebAssembly' in window);
export const engineReady = async () => localStorage.getItem('motor') === '1' && canHandsFree;

let modelPromise = null;
function loadModel() {
  modelPromise ??= new Promise((resolve, reject) => {
    const client = new VoskClient({
      logLevel: -2,
      workerUrl: new URL('../voz/vosk.worker.js', import.meta.url),
      wasmUrl: new URL('../voz/vosk.wasm', import.meta.url).href,
      // El modelo queda guardado en el teléfono después de la primera carga.
      modelUrl: 'modelo-es.tar.gz',
    });
    const fail = () => { modelPromise = null; client.worker.terminate(); reject(new Error('No se pudo cargar el motor de voz.')); };
    client.on('load', (m) => (m.result ? resolve(client) : fail()));
    client.on('error', fail);
    client.worker.addEventListener('error', fail);
  });
  return modelPromise;
}

export async function downloadEngine() {
  await (native ? native.cargar() : loadModel());
  localStorage.setItem('motor', '1');
}

// Escucha sin parar. Con phrases solo reconoce esas frases, lo que lo hace mucho más certero.
// saver: el motor descansa mientras hay silencio (solo en la app). onEnd: avisa si alguien más tomó el micrófono.
export async function startEngine({ phrases, onText, onPartial, signal, saver = false, onEnd }) {
  if (native) { await native.escuchar({ phrases, onText, onPartial, signal, saver, onEnd }); return; }
  const model = await loadModel();
  signal.throwIfAborted();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const ctx = new AudioContext({ sampleRate: RATE });
  const recognizer = phrases ? new model.KaldiRecognizer(RATE, JSON.stringify([...phrases, '[unk]'])) : new model.KaldiRecognizer(RATE);
  const close = () => {
    stream.getTracks().forEach((t) => t.stop());
    ctx.close();
    recognizer.remove();
  };
  try {
    await ctx.audioWorklet.addModule(new URL('./mic.js', import.meta.url));
    signal.throwIfAborted();
  } catch (err) { close(); throw err; }
  let waiting = 0;
  recognizer.on('result', (m) => {
    waiting = Math.max(0, waiting - 1);
    const text = m.result.text.replaceAll('[unk]', ' ').replace(/\s+/g, ' ').trim();
    if (text && !signal.aborted) onText(text);
  });
  recognizer.on('partialresult', (m) => {
    waiting = Math.max(0, waiting - 1);
    if (m.result.partial && !signal.aborted) onPartial?.(m.result.partial);
  });
  const mic = new AudioWorkletNode(ctx, 'mic', { numberOfOutputs: 0 });
  mic.port.onmessage = ({ data }) => {
    if (waiting >= MAX_WAITING || signal.aborted) return;
    waiting++;
    recognizer.acceptWaveformFloat(data, RATE);
  };
  ctx.createMediaStreamSource(stream).connect(mic);
  if (ctx.state === 'suspended') {
    ctx.resume();
    document.addEventListener('pointerdown', () => ctx.resume(), { once: true, signal });
  }
  signal.addEventListener('abort', close, { once: true });
}
