// Crea elementos sin usar innerHTML, para que ningún texto guardado se interprete como código.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}

const PATHS = {
  road: '<path d="M4 21 9.500 3M20 21 14.500 3M12 4v2.500M12 10.500v3M12 17.500V21"/>',
  mail: '<path d="M3 6h18v13H3zM3 7l9 7 9-7"/>',
  go: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  home: '<path d="M4 11.5 12 4l8 7.5V20h-5.5v-5.5h-5V20H4z"/>',
  play: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M6 4.5h4.2v15H6zM13.8 4.5H18v15h-4.2z" fill="currentColor" stroke="none"/>',
  next: '<path d="M5 5v14l10-7z" fill="currentColor" stroke="none"/><path d="M18 5v14"/>',
  prev: '<path d="M19 5v14L9 12z" fill="currentColor" stroke="none"/><path d="M6 5v14"/>',
  shuffle: '<path d="M3 7h3.5l9 10H20M3 17h3.5l2.6-2.9M13 9.6 15.5 7H20M17.5 4.5 20 7l-2.5 2.5M17.5 14.5 20 17l-2.5 2.5"/>',
  listen: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4.5" height="6.5" rx="1.5"/><rect x="16.5" y="14" width="4.5" height="6.5" rx="1.5"/>',
  note: '<path d="M5 3.5h9.5L19 8v12.5H5z"/><path d="M8.5 11h7M8.5 15h5"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="1.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  drive: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.2"/><path d="M3.3 10.5 9.9 12M20.7 10.5 14.1 12M12 14.2V21"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  news: '<path d="M4 5h13v14.5H6A2 2 0 0 1 4 17.5zM17 9h3v8.5a2 2 0 0 1-2 2M7.5 9h6M7.5 12.5h6M7.5 16h3.5"/>',
  today: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.400M5.6 18.4 7 17M17 7l1.4-1.4"/>',
  ball: '<circle cx="12" cy="12" r="9"/><path d="m12 8 3.8 2.8-1.4 4.4H9.600L8.2 10.800zM12 8V3.200M15.8 10.800l4.6-1.500M14.4 15.200l2.8 4M9.6 15.200l-2.8 4M8.2 10.8 3.6 9.3"/>',
  all: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  learn: '<path d="M3 9l9-4.500L21 9l-9 4.500zM7 11v5c3 2.5 7 2.5 10 0v-5"/>',
  alarm: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4.2l2.8 1.800M3 6.500 6.200 3.800M21 6.500 17.800 3.800M6.800 18.500 5 20.500M17.200 18.500 19 20.500"/>',
  mute: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4.5 7h15M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="m4 17 5-5 4 4 2.5-2.5L20 18"/><circle cx="15.5" cy="9" r="1.3"/>',
  search: '<circle cx="10.500" cy="10.500" r="6"/><path d="M15 15l5 5"/>',
  pin: '<path d="M12 21s7-6.2 7-11.500a7 7 0 0 0-14 0C5 14.800 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.300"/>',
  phone: '<path d="M5 4h4l1.800 4.600-2.300 1.700a12 12 0 0 0 5.200 5.200l1.700-2.300L20 15v4a1.500 1.500 0 0 1-1.600 1.500C10.500 20 4 13.500 3.500 5.600A1.500 1.500 0 0 1 5 4z"/>',
  bag: '<path d="M3.500 8h17v11.500h-17zM8.500 8V5h7v3M3.500 13h17"/>',
  tick: '<path d="m5 12.5 4.500 4.500L19 7.500"/>',
  check: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="m8 12 3 3 5.500-6"/>',
  money: '<rect x="3" y="6" width="18" height="12" rx="1.500"/><circle cx="12" cy="12" r="2.600"/><path d="M6.500 12h.01M17.500 12h.01"/>',
  chat: '<path d="M4 5h16v11H11l-5 4v-4H4z"/><path d="M8 9h8M8 12h5"/>',
  video: '<rect x="3" y="5.5" width="18" height="13" rx="3"/><path d="M10.500 9.300v5.400l4.500-2.700z"/>',
  desk: '<rect x="3" y="4.5" width="18" height="12" rx="1.500"/><path d="M9 20h6M12 16.500V20"/>',
  link: '<path d="M14 4h6v6M20 4l-9 9M18 14v5.5H4.5V6H10"/>',
};

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = PATHS[name];
  return svg;
}

let toastTimer;
export function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 4500);
}

// Ventana de formulario. build recibe close(valor) y devuelve el contenido; se resuelve con ese valor.
function dialog(build) {
  return new Promise((resolve) => {
    const dlg = h('dialog', { class: 'dialog' });
    let result = null;
    const leave = () => dlg.close();
    const close = (value) => { result = value; dlg.close(); };
    dlg.append(build(close));
    dlg.addEventListener('close', () => {
      window.removeEventListener('hashchange', leave);
      dlg.remove();
      resolve(result);
    });
    window.addEventListener('hashchange', leave);
    document.body.append(dlg);
    dlg.showModal();
  });
}

export const confirmBox = (title, detail, action) => dialog((close) => h('div', {},
  h('h2', {}, title),
  h('p', {}, detail),
  h('div', { class: 'dialog-actions' },
    h('button', { class: 'btn quiet', onclick: () => close(false) }, 'Cancelar'),
    h('button', { class: 'btn danger', onclick: () => close(true) }, action))));

export const formBox = (title, fields, action, extra = null) => dialog((close) => {
  const inputs = fields.map((f) => h('input', { name: f.name, type: f.type ?? 'text', value: f.value ?? '', placeholder: f.placeholder ?? '', required: true, maxLength: f.max ?? (f.type === 'url' ? 2000 : 80) }));
  return h('form', {
    onsubmit: (e) => {
      e.preventDefault();
      close(Object.fromEntries(inputs.map((i) => [i.name, i.value.trim()])));
    },
  },
  h('h2', {}, title),
  fields.map((f, i) => h('label', { class: 'field' }, h('span', {}, f.label), inputs[i])),
  extra,
  h('div', { class: 'dialog-actions' },
    h('button', { class: 'btn quiet', type: 'button', onclick: () => close(null) }, 'Cancelar'),
    h('button', { class: 'btn' }, action)));
});

export const menuBox = (title, options) => dialog((close) => h('div', {},
  h('h2', {}, title),
  h('div', { class: 'menu' }, options.map((o) => h('button', { onclick: () => close(o.value) },
    h('strong', {}, o.label), h('span', {}, o.detail)))),
  h('div', { class: 'dialog-actions' }, h('button', { class: 'btn quiet', onclick: () => close(null) }, 'Cancelar'))));

export function pickFiles(accept, multiple = true) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, multiple, class: 'offscreen' });
    const done = (files) => { input.remove(); resolve(files); };
    input.addEventListener('change', () => done([...input.files]));
    input.addEventListener('cancel', () => done([]));
    document.body.append(input); // Safari ignora el evento si el campo no está en la página.
    input.click();
  });
}

export function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Abre el menú "Compartir" del teléfono; si no existe, descarga el archivo.
export async function shareFile(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (err) {
      if (err.name === 'AbortError') return 'cancelled';
    }
  }
  saveFile(blob, name);
  return 'saved';
}

let visited = 0;
export function go(hash, replace = false) {
  if (replace) { visited--; location.replace(`#${hash}`); } // Reemplazar no agrega una pantalla al historial.
  else location.hash = hash;
}

window.addEventListener('hashchange', () => { visited++; });
export function goBack(fallback) {
  if (visited > 0) { visited -= 2; history.back(); } else go(fallback, true);
}

export const errorText = (err) => (err?.name === 'QuotaExceededError'
  ? 'No queda espacio en este equipo para guardar esto. Borra algún audio e inténtalo de nuevo.'
  : 'No se pudo guardar. Inténtalo de nuevo.');

export const clock = (s) => {
  if (!Number.isFinite(s)) return '0:00';
  const t = Math.floor(s);
  const m = Math.floor(t / 60) % 60;
  const hrs = Math.floor(t / 3600);
  const ss = String(t % 60).padStart(2, '0');
  return hrs ? `${hrs}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};

export const pad = (n) => String(n).padStart(2, '0');
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const dayDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
export const longDay = (iso) => dayDate(iso).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
