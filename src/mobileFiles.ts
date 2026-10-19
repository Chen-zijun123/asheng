const DATABASE_NAME = "asheng-mobile-media-v1";
const STORE_NAME = "audio";

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  const database = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode);
    const request = action(transaction.objectStore(STORE_NAME));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => reject(transaction.error);
  });
}

export async function storeMobileAudio(id: string, file: Blob) {
  await withStore("readwrite", (store) => store.put(file, id));
}

export async function loadMobileAudio(id: string) {
  return withStore<Blob | undefined>("readonly", (store) => store.get(id));
}

export async function removeMobileAudio(id: string) {
  await withStore("readwrite", (store) => store.delete(id));
}
