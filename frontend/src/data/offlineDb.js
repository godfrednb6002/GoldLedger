const DATABASE_NAME = 'goldledger-offline';
const DATABASE_VERSION = 1;
const COMPLETED_EVENT_TTL = 5 * 60 * 1000;

let databasePromise;

const openDatabase = () => {
  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('This browser does not support offline storage.'));
      return;
    }

    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('snapshots')) {
        database.createObjectStore('snapshots', { keyPath: 'userId' });
      }
      if (!database.objectStoreNames.contains('mutations')) {
        database.createObjectStore('mutations', { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains('syncEvents')) {
        database.createObjectStore('syncEvents', { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains('meta')) {
        database.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => {
        database.close();
        databasePromise = null;
      };
      resolve(database);
    };
    request.onerror = () => {
      databasePromise = null;
      reject(request.error || new Error('Could not open offline storage.'));
    };
  });

  return databasePromise;
};

const requestValue = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error || new Error('Offline storage request failed.'));
});

const transactionDone = (transaction) => new Promise((resolve, reject) => {
  transaction.oncomplete = () => resolve();
  transaction.onabort = () => reject(transaction.error || new Error('Offline storage transaction aborted.'));
  transaction.onerror = () => reject(transaction.error || new Error('Offline storage transaction failed.'));
});

const read = async (storeName, key) => {
  const database = await openDatabase();
  const transaction = database.transaction(storeName, 'readonly');
  const done = transactionDone(transaction);
  const value = await requestValue(transaction.objectStore(storeName).get(key));
  await done;
  return value;
};

const readAll = async (storeName) => {
  const database = await openDatabase();
  const transaction = database.transaction(storeName, 'readonly');
  const done = transactionDone(transaction);
  const values = await requestValue(transaction.objectStore(storeName).getAll());
  await done;
  return values;
};

const write = async (storeName, value) => {
  const database = await openDatabase();
  const transaction = database.transaction(storeName, 'readwrite');
  transaction.objectStore(storeName).put(value);
  await transactionDone(transaction);
};

const remove = async (storeName, key) => {
  const database = await openDatabase();
  const transaction = database.transaction(storeName, 'readwrite');
  transaction.objectStore(storeName).delete(key);
  await transactionDone(transaction);
};

export const loadSnapshot = async (userId) => (await read('snapshots', userId))?.data || null;

export const saveSnapshot = (userId, data) =>
  write('snapshots', { userId, data, savedAt: Date.now() });

export const saveSnapshotAndMutation = async (userId, data, mutation) => {
  const database = await openDatabase();
  const transaction = database.transaction(['snapshots', 'mutations'], 'readwrite');
  const done = transactionDone(transaction);
  transaction.objectStore('snapshots').put({ userId, data, savedAt: Date.now() });
  transaction.objectStore('mutations').put(mutation);
  await done;
};

export const saveSnapshotAndDeleteMutation = async (userId, data, mutationId) => {
  const database = await openDatabase();
  const transaction = database.transaction(['snapshots', 'mutations'], 'readwrite');
  const done = transactionDone(transaction);
  transaction.objectStore('snapshots').put({ userId, data, savedAt: Date.now() });
  transaction.objectStore('mutations').delete(mutationId);
  await done;
};

export const loadCachedUser = async () => (await read('meta', 'active-user'))?.user || null;

export const saveCachedUser = (user) =>
  write('meta', { key: 'active-user', user, savedAt: Date.now() });

export const clearCachedUser = () => remove('meta', 'active-user');

export const loadMutations = async (userId) =>
  (await readAll('mutations'))
    .filter((mutation) => mutation.userId === userId)
    .sort((left, right) => left.createdAt - right.createdAt);

export const saveMutation = (mutation) => write('mutations', mutation);

export const deleteMutation = (id) => remove('mutations', id);

export const loadSyncEvents = async (userId, now = Date.now()) => {
  const database = await openDatabase();
  const transaction = database.transaction('syncEvents', 'readwrite');
  const done = transactionDone(transaction);
  const store = transaction.objectStore('syncEvents');
  const events = await requestValue(store.getAll());
  const visible = [];

  for (const event of events) {
    if (event.completedAt + COMPLETED_EVENT_TTL <= now) {
      store.delete(event.id);
    } else if (event.userId === userId) {
      visible.push(event);
    }
  }

  await done;
  return visible.sort((left, right) => right.completedAt - left.completedAt);
};

export const saveSyncEvent = (event) => write('syncEvents', event);
