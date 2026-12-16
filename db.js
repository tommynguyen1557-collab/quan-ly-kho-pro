(function () {
  const DB_NAME = 'NQ_QuanLiKho_DB';
  const DB_VERSION = 1;
  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;

        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('products')) {
          const store = db.createObjectStore('products', {
            keyPath: 'id',
            autoIncrement: true
          });
          store.createIndex('sku', 'sku', { unique: false });
        }
        if (!db.objectStoreNames.contains('transactions')) {
          const txStore = db.createObjectStore('transactions', {
            keyPath: 'id',
            autoIncrement: true
          });
          txStore.createIndex('dateStr', 'dateStr', { unique: false });
          txStore.createIndex('type', 'type', { unique: false });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return dbPromise;
  }

  async function withStore(storeName, mode, callback) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = callback(store);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function clearStore(storeName) {
    return withStore(storeName, 'readwrite', (store) => store.clear());
  }

  window.NQDB = {
    async init() {
      await openDB();
    },

    async getSetting(key) {
      const row = await withStore('settings', 'readonly', (store) => store.get(key));
      return row ? row.value : null;
    },

    async setSetting(key, value) {
      return withStore('settings', 'readwrite', (store) =>
        store.put({ key, value })
      );
    },

    async getAll(storeName) {
      return withStore(storeName, 'readonly', (store) => store.getAll());
    },

    async getById(storeName, id) {
      return withStore(storeName, 'readonly', (store) => store.get(id));
    },

    async add(storeName, data) {
      return withStore(storeName, 'readwrite', (store) => store.add(data));
    },

    async put(storeName, data) {
      return withStore(storeName, 'readwrite', (store) => store.put(data));
    },

    async remove(storeName, id) {
      return withStore(storeName, 'readwrite', (store) => store.delete(id));
    },

    async exportBackup() {
      const [settings, products, transactions] = await Promise.all([
        this.getAll('settings'),
        this.getAll('products'),
        this.getAll('transactions')
      ]);
      return JSON.stringify(
        {
          app: 'NQ Quản Lí Kho',
          version: 1,
          exportedAt: new Date().toISOString(),
          settings,
          products,
          transactions
        },
        null,
        2
      );
    },

    async importBackup(jsonText) {
      const parsed = JSON.parse(jsonText);
      if (!parsed || !Array.isArray(parsed.products) || !Array.isArray(parsed.transactions)) {
        throw new Error('Tệp sao lưu không hợp lệ.');
      }

      await Promise.all([
        clearStore('settings'),
        clearStore('products'),
        clearStore('transactions')
      ]);

      const db = await openDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(['settings', 'products', 'transactions'], 'readwrite');
        (parsed.settings || []).forEach((item) => tx.objectStore('settings').put(item));
        parsed.products.forEach((item) => tx.objectStore('products').put(item));
        parsed.transactions.forEach((item) => tx.objectStore('transactions').put(item));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
  };
})();
