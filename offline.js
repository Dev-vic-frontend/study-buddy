// A small store on the device (IndexedDB) for copies of saved study sets, so they open with no
// internet. localStorage is too small for many sets with their full notes.

const DB = "study-buddy";
const STORE = "kv";
let opening = null;

function db() {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    opening.catch(() => { opening = null; });
  }
  return opening;
}

async function run(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const get = (key) => run("readonly", (s) => s.get(key)).catch(() => undefined);
export const set = (key, value) => run("readwrite", (s) => s.put(value, key));
export const del = (key) => run("readwrite", (s) => s.delete(key)).catch(() => {});
export const keys = () => run("readonly", (s) => s.getAllKeys()).catch(() => []);

/** Removes everything (on sign-out, so a shared computer doesn't keep someone's notes). */
export const clear = () => run("readwrite", (s) => s.clear()).catch(() => {});
