/**
 * Маленькое хранилище «ключ → значение» в IndexedDB: варианты проекта и свои
 * 3D-модели (они крупнее, чем помещается в localStorage). Без IndexedDB
 * (приватный режим, старый браузер) — в памяти до перезагрузки.
 */
/** @returns { get, set, del, all } — отдельная база: новая не трогает версию старых */
export function createIdb(name, stores, version = 1) {
  let dbPromise = null;
  const memory = new Map(stores.map((s) => [s, new Map()]));

  function open() {
    if (!('indexedDB' in globalThis)) return Promise.resolve(null);
    if (!dbPromise) {
      dbPromise = new Promise((resolve) => {
        try {
          const req = indexedDB.open(name, version);
          req.onupgradeneeded = () => {
            for (const s of stores) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s);
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
          req.onblocked = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }
    return dbPromise;
  }

  function tx(db, store, mode, fn) {
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const req = fn(t.objectStore(store));
      t.oncomplete = () => resolve(req?.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }

  return {
    async get(store, key) {
      const db = await open();
      if (!db) return memory.get(store).get(key);
      return tx(db, store, 'readonly', (s) => s.get(key));
    },
    async set(store, key, value) {
      const db = await open();
      if (!db) return void memory.get(store).set(key, value);
      await tx(db, store, 'readwrite', (s) => s.put(value, key));
    },
    /** Прочитать и записать одной транзакцией: другая вкладка не вклинится. fn(старое) → новое. */
    async patch(store, key, fn) {
      const db = await open();
      if (!db) return void memory.get(store).set(key, fn(memory.get(store).get(key)));
      await tx(db, store, 'readwrite', (s) => {
        const req = s.get(key);
        req.onsuccess = () => s.put(fn(req.result), key);
        return req;
      });
    },
    async del(store, key) {
      const db = await open();
      if (!db) return void memory.get(store).delete(key);
      await tx(db, store, 'readwrite', (s) => s.delete(key));
    },
    /** Все значения хранилища: [{ key, value }]. */
    async all(store) {
      const db = await open();
      if (!db) return [...memory.get(store)].map(([key, value]) => ({ key, value }));
      const [keys, values] = await Promise.all([tx(db, store, 'readonly', (s) => s.getAllKeys()), tx(db, store, 'readonly', (s) => s.getAll())]);
      return keys.map((key, i) => ({ key, value: values[i] }));
    },
  };
}

const main = createIdb('houseplan', ['variants', 'models']);
export const idbGet = main.get;
export const idbSet = main.set;
export const idbDel = main.del;
export const idbAll = main.all;
