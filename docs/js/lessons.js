import { lesson, progress, saveProgress } from './data.js';
import { isReading, read } from './reader.js';
import { toast } from './ui.js';

// Lee una lección desde donde quedó y guarda el avance. Con follow, al terminar sigue con la próxima del plan. Devuelve false si no se pudo bajar.
export async function startLesson(entry, { readAloud = read, onDone, follow = false, intro = '' } = {}) {
  const l = await lesson(entry.archivo);
  if (!l?.segmentos?.length) { toast('No se pudo bajar la lección. Prueba cuando tengas mejor señal.'); return false; }
  const { done } = await progress();
  localStorage.setItem('leccion-actual', entry.id);
  const lead = intro ? 1 : 0;
  readAloud({
    title: l.titulo, segments: [...(intro ? [intro] : []), ...l.segmentos], at: done[entry.id]?.at ? done[entry.id].at + lead : 0,
    onIndex: (at) => saveProgress(entry.id, { at: Math.max(0, at - lead) }),
    onDone: async () => {
      saveProgress(entry.id, { at: 0, fin: Date.now() });
      localStorage.setItem('leccion-ultima', entry.id);
      localStorage.removeItem('leccion-actual');
      if (follow) {
        const { next } = await progress();
        // Sigue sola con la próxima materia, salvo que entre medio se haya puesto a leer otra cosa.
        if (next && !isReading() && await startLesson(next, { readAloud, onDone, follow, intro: `Si quieres, dime «ponle un seis» para calificar esta lección, del uno al siete. Ahora sigamos con ${next.titulo}.` })) return;
      }
      onDone?.();
    },
  });
  return true;
}

// Deja la lección actual y pasa a otra. Lo que se deja a medias cuenta como que gustó poco.
export async function otherLesson(options) {
  const { next: current } = await progress();
  if (localStorage.getItem('leccion-actual')) {
    localStorage.removeItem('leccion-actual');
    localStorage.setItem('leccion-ultima', current?.id ?? '');
  }
  const { next } = await progress();
  return next ? startLesson(next, options) : false;
}
