// Todo se guarda en el propio equipo (IndexedDB). Solo si la persona vincula sus equipos, enlace.js comparte una copia cifrada.
let dbPromise;

function open() {
  dbPromise ??= new Promise((resolve, reject) => {
    // «ruta» es el nombre original de la app. No cambiarlo: ahí están los datos guardados en cada teléfono.
    const req = indexedDB.open('ruta', 2);
    req.onupgradeneeded = (e) => {
      const db = req.result;
      if (e.oldVersion < 1) {
        db.createObjectStore('collections', { keyPath: 'id' });
        db.createObjectStore('tracks', { keyPath: 'id' }).createIndex('collectionId', 'collectionId');
        db.createObjectStore('notes', { keyPath: 'id' });
        db.createObjectStore('blobs');
      }
      for (const store of ['tareas', 'gastos', 'datos']) db.createObjectStore(store, { keyPath: 'id' });
    };
    req.onsuccess = () => {
      // Si otra ventana abre una versión más nueva, esta suelta la base para no bloquearla.
      req.result.onversionchange = () => { req.result.close(); dbPromise = undefined; };
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
    // A veces el teléfono nunca contesta: se avisa, para mostrar «Reintentar» en vez de una pantalla en blanco.
    setTimeout(() => reject(new Error('El teléfono no entregó lo guardado.')), 10000);
  });
  dbPromise.catch(() => { dbPromise = undefined; });
  return dbPromise;
}

// Ejecuta fn dentro de una transacción; se resuelve cuando los datos quedaron escritos.
export async function tx(stores, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    const req = fn(t);
    t.oncomplete = () => resolve(req?.result);
    t.onerror = t.onabort = () => reject(t.error);
  });
}

export const uid = () => crypto.randomUUID();
export const get = (store, id) => tx([store], 'readonly', (t) => t.objectStore(store).get(id));
export const all = (store) => tx([store], 'readonly', (t) => t.objectStore(store).getAll());
// Avisa que hay algo nuevo para los otros equipos.
const changed = (result) => { window.dispatchEvent(new Event('nexuscambio')); return result; };
export const put = (store, value) => tx([store], 'readwrite', (t) => t.objectStore(store).put(value)).then(changed);
export const remove = (store, id) => tx([store], 'readwrite', (t) => t.objectStore(store).delete(id)).then(changed);
export const getBlob = (id) => get('blobs', id);

export async function tracksOf(collection) {
  const rows = await tx(['tracks'], 'readonly', (t) => t.objectStore('tracks').index('collectionId').getAll(collection.id));
  const byId = new Map(rows.map((r) => [r.id, r]));
  return collection.trackIds.map((id) => byId.get(id)).filter(Boolean);
}

export function addTrack(collection, track, blob) {
  return tx(['collections', 'tracks', 'blobs'], 'readwrite', (t) => {
    t.objectStore('blobs').put(blob, track.id);
    t.objectStore('tracks').put(track);
    // Se relee la colección para no pisar el progreso de escucha guardado entre medio.
    const store = t.objectStore('collections');
    store.get(collection.id).onsuccess = (e) => {
      const row = e.target.result;
      row.trackIds.push(track.id);
      store.put(row);
    };
  });
}

export function patchCollection(id, patch) {
  return tx(['collections'], 'readwrite', (t) => {
    const store = t.objectStore('collections');
    store.get(id).onsuccess = (e) => {
      if (e.target.result) store.put({ ...e.target.result, ...patch });
    };
  });
}

export function removeTrack(collectionId, trackId) {
  return tx(['collections', 'tracks', 'blobs'], 'readwrite', (t) => {
    t.objectStore('blobs').delete(trackId);
    t.objectStore('tracks').delete(trackId);
    const store = t.objectStore('collections');
    store.get(collectionId).onsuccess = (e) => {
      const row = e.target.result;
      row.trackIds = row.trackIds.filter((x) => x !== trackId);
      if (row.pos?.trackId === trackId) row.pos = null;
      store.put(row);
    };
  });
}

export function removeCollection(collection) {
  return tx(['collections', 'tracks', 'blobs'], 'readwrite', (t) => {
    for (const id of collection.trackIds) {
      t.objectStore('blobs').delete(id);
      t.objectStore('tracks').delete(id);
    }
    t.objectStore('collections').delete(collection.id);
  }).then(changed);
}

export const dropBlob = (id) => tx(['blobs'], 'readwrite', (t) => t.objectStore('blobs').delete(id));
export const putBlob = (id, blob) => tx(['blobs'], 'readwrite', (t) => t.objectStore('blobs').put(blob, id));

export function removeNote(note) {
  return tx(['notes', 'blobs'], 'readwrite', (t) => {
    for (const img of note.images) t.objectStore('blobs').delete(img.id);
    t.objectStore('notes').delete(note.id);
  }).then(changed);
}

export function removeNoteImage(note, imageId) {
  return tx(['notes', 'blobs'], 'readwrite', (t) => {
    t.objectStore('blobs').delete(imageId);
    t.objectStore('notes').put(note);
  }).then(changed);
}

// Pide al teléfono que no borre los datos cuando le falte espacio.
export const askPersistence = () => navigator.storage?.persist?.().catch(() => false);
