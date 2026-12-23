// Lee en voz alta una lista de frases, y se puede pausar, repetir o saltar.
import { speak } from './voice.js';

const bus = new EventTarget();
let run = null;

export const reading = { title: '', segments: [], at: 0, playing: false, onIndex: null, onDone: null };
export const onReader = (fn, signal) => bus.addEventListener('change', fn, { signal });
export const isReading = () => reading.segments.length > 0;
const emit = () => bus.dispatchEvent(new Event('change'));

async function loop() {
  run?.abort();
  const mine = new AbortController();
  run = mine;
  reading.playing = true;
  while (reading.at < reading.segments.length) {
    reading.onIndex?.(reading.at);
    emit();
    await speak(reading.segments[reading.at], mine.signal, reading.segments[reading.at + 1]);
    if (mine.signal.aborted) return;
    reading.at++;
  }
  const { onDone } = reading;
  stopReading();
  onDone?.();
}

export function read({ title, segments, at = 0, onIndex = null, onDone = null }) {
  Object.assign(reading, { title, segments, at: at < segments.length ? at : 0, onIndex, onDone });
  loop();
}
export function pauseReading() {
  run?.abort();
  reading.playing = false;
  emit();
}
export function resumeReading() { if (isReading()) loop(); }
export function stepReading(delta) {
  if (!isReading()) return;
  reading.at = Math.min(Math.max(reading.at + delta, 0), reading.segments.length - 1);
  loop();
}
export function stopReading() {
  run?.abort();
  run = null;
  Object.assign(reading, { title: '', segments: [], at: 0, playing: false, onIndex: null, onDone: null });
  emit();
}
