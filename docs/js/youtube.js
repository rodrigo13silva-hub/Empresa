// Listas de YouTube con su reproductor oficial (IFrame Player API).
// Reglas de YouTube que hay que respetar: el video va siempre a la vista, sin nada encima y de al menos 200 × 200;
// no suena en segundo plano, y los anuncios no se tocan. https://developers.google.com/youtube/terms/required-minimum-functionality
import { h, toast } from './ui.js';

const API = 'https://www.youtube.com/iframe_api';
const PLAYING = 1;
const ENDED = 0;
const PAUSED = 2;
const MAX_FAILURES = 5;

// Saca la lista o el video de un enlace de YouTube o YouTube Music. Devuelve { list }, { video } o { error }.
export function parseLink(text) {
  let url;
  try { url = new URL(text); } catch { return { error: 'Ese enlace no es válido.' }; }
  const host = url.hostname.replace(/^(?:www|m|music)\./, '');
  if (host !== 'youtube.com' && host !== 'youtu.be') return { error: 'Tiene que ser un enlace de YouTube o YouTube Music.' };
  const list = (url.searchParams.get('list') ?? '').replace(/^VL/, '');
  if (/^(?:LL|LM|WL)$/.test(list)) return { error: '«Me gusta» y «Ver más tarde» son privadas y no se pueden abrir aquí. Guarda las canciones en una lista «No listada».' };
  if (/^RD/.test(list)) return { error: 'Los mix automáticos no se pueden abrir aquí. Guarda las canciones en una lista «No listada».' };
  if (/^[\w-]{12,60}$/.test(list)) return { list };
  const video = host === 'youtu.be' ? url.pathname.slice(1) : url.searchParams.get('v') ?? url.pathname.match(/^\/(?:shorts|live)\/([^/]+)/)?.[1] ?? '';
  return /^[\w-]{11}$/.test(video) ? { video } : { error: 'No encontré una lista ni un video en ese enlace.' };
}

let api = null;
function loadApi() {
  api ??= new Promise((resolve, reject) => {
    const script = h('script', { src: API });
    const fail = () => { clearTimeout(timer); script.remove(); api = null; reject(new Error('No pude abrir YouTube. Revisa tu conexión.')); };
    const timer = setTimeout(fail, 15000);
    script.addEventListener('error', fail);
    window.onYouTubeIframeAPIReady = () => { clearTimeout(timer); resolve(window.YT); };
    document.head.append(script);
  });
  return api;
}

// Maneja el reproductor dentro de slot, que debe seguir en la página mientras se use: al moverlo, YouTube parte de cero.
export function createVideo(slot, { onChange, signal }) {
  let yt = null;
  let creating = null;
  let source = null;
  let wanted = false; // Si debería estar sonando, aunque YouTube todavía esté cargando.
  let failures = 0;
  let kept = { index: 0, time: 0 }; // Dónde quedó la vez anterior, hasta que empiece a sonar.
  let started = false;

  const count = () => yt?.getPlaylist?.()?.length ?? 0;
  const index = () => Math.max(0, yt?.getPlaylistIndex?.() ?? 0);

  function failed({ data }) {
    if (!source) return;
    failures++;
    const why = data === 153 ? 'YouTube no reconoció la app.' : 'YouTube no permite ese video aquí.';
    if (source.list && data !== 153 && failures < Math.min(MAX_FAILURES, count())) { toast(`${why} Sigo con el próximo.`); yt.nextVideo(); return; }
    wanted = false;
    toast(source.list && !started ? 'No pude abrir esa lista. Revisa que sea «Pública» o «No listada».' : why);
    onChange();
  }

  async function player() {
    const YT = await loadApi();
    signal.throwIfAborted();
    creating ??= new Promise((resolve) => {
      const place = h('div');
      slot.replaceChildren(place);
      const made = new YT.Player(place, {
        width: '100%',
        height: '100%',
        playerVars: { playsinline: 1, rel: 0, origin: location.origin },
        events: {
          onReady: () => { yt = made; resolve(made); },
          onStateChange: ({ data }) => {
            if (data === PLAYING) { failures = 0; wanted = true; started = true; if (source?.list) yt.setLoop(true); } else if (data === ENDED || data === PAUSED) wanted = false;
            onChange();
          },
          onError: failed,
          onAutoplayBlocked: () => { wanted = false; toast('Toca el video una vez para que empiece.'); onChange(); },
        },
      });
      signal.addEventListener('abort', () => { source = null; yt = null; made.destroy?.(); });
    });
    return creating;
  }

  return {
    async open(next, { pos, autoplay }) {
      source = next;
      failures = 0;
      wanted = autoplay;
      kept = pos ?? { index: 0, time: 0 };
      started = false;
      onChange();
      try {
        const p = await player();
        if (signal.aborted || source !== next) return;
        const start = Math.floor(kept.time);
        const run = wanted; // Pudo pedirse una pausa mientras cargaba.
        if (next.list) p[run ? 'loadPlaylist' : 'cuePlaylist']({ listType: 'playlist', list: next.list, index: kept.index, startSeconds: start });
        else p[run ? 'loadVideoById' : 'cueVideoById']({ videoId: next.video, startSeconds: start });
      } catch (err) {
        if (signal.aborted || source !== next) return;
        wanted = false;
        toast(err.message);
        onChange();
      }
    },
    close() { source = null; wanted = false; yt?.stopVideo(); },
    play() { wanted = true; yt?.playVideo(); onChange(); },
    pause() { wanted = false; yt?.pauseVideo(); onChange(); },
    playing: () => wanted,
    step(by) {
      if (!yt) return;
      wanted = true;
      if (!source.list || (by < 0 && yt.getCurrentTime() > 5)) { yt.seekTo(0, true); yt.playVideo(); } else if (by > 0) yt.nextVideo(); else yt.previousVideo();
    },
    seek(to) { yt?.seekTo(Math.max(0, to), true); },
    time: () => ({ now: yt?.getCurrentTime?.() ?? 0, total: yt?.getDuration?.() ?? 0 }),
    where: () => (started && yt ? { index: index(), time: yt.getCurrentTime() } : kept),
    title: () => (started && yt?.getVideoData?.()?.title) || '',
    label: () => (source?.list && count() ? `Video ${index() + 1} de ${count()}` : 'YouTube'),
    link: () => { const id = started && yt?.getVideoData?.()?.video_id; return id ? `https://www.youtube.com/watch?${new URLSearchParams({ v: id, t: `${Math.floor(yt.getCurrentTime())}s` })}` : ''; },
  };
}
