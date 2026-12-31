// La lista de compras: se arma hablando en cualquier equipo y se marca en el supermercado. Vive en una fila de «datos» y se comparte entre los equipos.
import { askPersistence, get, put, uid } from './db.js';
import { confirmBox, goBack, h, icon } from './ui.js';
import { findByName, plain } from './voice.js';

const LIST = '(?:la |mi )?lista(?: (?:de(?: las)? compras|del? (?:super|supermercado|almacen|feria)))?';
const NAMED = '(?:la |mi )?lista (?:de(?: las)? compras|del? (?:super|supermercado|almacen|feria))';
const capital = (s) => s[0].toUpperCase() + s.slice(1);
// «Leche, huevos y arroz» son tres cosas.
const split = (s) => s.split(/\s*[,;]\s*(?:y\s+)?|\s+y\s+/i).map((x) => x.replace(/^(?:el|la|los|las|unos|unas|un poco de)\s+/i, '').replace(/[.!?]+$/, '').trim()).filter(Boolean).slice(0, 30);
// Corta la frase tal como se dijo, según dónde calzó sin tildes.
const cut = (said, from, count) => said.trim().split(/\s+/).slice(from, from + count).join(' ');
const words = (s) => (s ? s.trim().split(' ').length : 0);

// Entiende lo que se pide sobre la lista: { do: 'buy' | 'bought', items } , { do: 'buyList' }, { do: 'buyClear' }. null si no era eso.
export function askShopping(said) {
  const t = plain(said);
  let m = t.match(new RegExp(`^((?:agrega|anota|suma|anade|apunta)(?:me|r)? )(.+?) (?:a|en) ${LIST}$`)) ?? t.match(new RegExp(`^((?:pon|mete)(?:me)? )(.+?) (?:a|en) ${NAMED}$`));
  if (m) return { do: 'buy', items: split(cut(said, words(m[1]), words(m[2]))) };
  m = t.match(new RegExp(`^((?:(?:a|en) ${LIST} )(?:agrega|anota|suma|anade|apunta|pon)(?:me|le)? )(.+)$`));
  if (m) return { do: 'buy', items: split(cut(said, words(m[1]), words(m[2]))) };
  m = t.match(new RegExp(`^((?:agrega|anota|suma|anade|apunta|pon)(?:me|le|r)? (?:a|en) ${LIST} )(.+)$`));
  if (m) return { do: 'buy', items: split(cut(said, words(m[1]), 99)) };
  m = t.match(new RegExp(`^((?:saca|quita|borra|elimina|tacha|marca) )(.+?) (?:de|en) ${LIST}$`));
  if (m) return { do: 'bought', items: split(cut(said, words(m[1]), words(m[2]))) };
  if (new RegExp(`^(?:borra|vacia|limpia|elimina) ${LIST}$`).test(t)) return { do: 'buyClear' };
  if (new RegExp(`^(?:(?:que (?:hay|tengo|falta|llevo)(?: anotado)? en|dime|lee|leeme|muestrame|cual es|abre) ${LIST}|${NAMED}|que (?:tengo|hay|me falta) (?:que |por )?comprar)$`).test(t)) return { do: 'buyList' };
  return null;
}

const load = async () => (await get('datos', 'compras'))?.list ?? [];
async function save(list) { await put('datos', { id: 'compras', list }); askPersistence(); }
const open = (list) => list.filter((x) => !x.done);
const joined = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names.at(-1)}` : names[0]);

export async function addShopping(items) {
  const list = await load();
  const fresh = items.filter((x, i) => !open(list).some((y) => plain(y.text) === plain(x)) && items.findIndex((y) => plain(y) === plain(x)) === i);
  // Lo comprado hace más de un mes ya no sirve ni para mirar.
  if (fresh.length) await save([...list.filter((x) => !x.done || Date.now() - x.done < 30 * 86400000), ...fresh.map((x) => ({ id: uid(), text: capital(x), done: 0, created: Date.now() }))]);
  if (!fresh.length) return `Ya ${items.length > 1 ? 'estaban' : 'estaba'} en la lista.`;
  return `Anoté ${joined(fresh.map((x) => x.toLowerCase()))} en la lista de compras.`;
}
export async function takeShopping(items) {
  const list = await load();
  const gone = new Set(items.map((x) => findByName(x, open(list).map((item) => ({ name: item.text, item })))?.item.id).filter(Boolean));
  if (!gone.size) return `No veo ${joined(items.map((x) => x.toLowerCase()))} en la lista.`;
  await save(list.map((x) => (gone.has(x.id) ? { ...x, done: Date.now() } : x)));
  const left = open(await load()).length;
  return `Listo, ${left ? `${left === 1 ? 'queda una cosa' : `quedan ${left} cosas`} por comprar.` : 'ya no queda nada por comprar.'}`;
}
export async function tellShopping() {
  const left = open(await load());
  return left.length ? `Tienes que comprar ${joined(left.slice(0, 20).map((x) => x.text.toLowerCase()))}.${left.length > 20 ? ` Y ${left.length - 20} cosas más.` : ''}` : 'La lista de compras está vacía.';
}
export const countShopping = async () => open(await load()).length;
export const clearShopping = () => save([]);

export async function shoppingView({ rerender }) {
  const list = await load();
  const input = h('input', { placeholder: 'Pan, leche y huevos', 'aria-label': 'Qué falta comprar', required: true, maxLength: 300 });
  const line = (x) => h('li', { class: 'row' }, h('label', { class: 'row-main check' },
    h('input', { type: 'checkbox', checked: !!x.done, onchange: async () => { await save((await load()).map((y) => (y.id === x.id ? { ...y, done: y.done ? 0 : Date.now() } : y))); rerender(); } }), h('span', {}, x.text)));
  const [left, done] = [open(list), list.filter((x) => x.done).sort((a, b) => b.done - a.done).slice(0, 20)];
  return h('div', { class: 'page' },
    h('header', { class: 'top' }, h('button', { class: 'round quiet', 'aria-label': 'Volver', onclick: () => goBack('todo') }, icon('back')), h('h1', {}, 'Lista de compras')),
    h('form', { class: 'add', onsubmit: async (e) => { e.preventDefault(); await addShopping(split(input.value)); rerender(); } }, input, h('button', { class: 'round', 'aria-label': 'Agregar' }, icon('plus'))),
    left.length ? h('ul', { class: 'rows' }, left.map(line)) : h('p', { class: 'hint' }, 'No falta nada. Di «agrega pan a la lista de compras».'),
    done.length > 0 && h('section', {}, h('h2', {}, 'Compradas'), h('ul', { class: 'rows done' }, done.map(line)),
      h('button', { class: 'quiet', onclick: async () => { if (await confirmBox('¿Borrar lo comprado?', 'Lo que falta queda en la lista.', 'Borrar')) { await save(open(await load())); rerender(); } } }, 'Borrar lo comprado')));
}
