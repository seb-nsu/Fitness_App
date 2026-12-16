// Remembers the chosen folders between visits. IndexedDB holds only the two folder handles,
// never training data (Entscheidung 11: data lives as JSON files).

const DB_NAME = "fitcore-studio";
const STORE = "handles";

export type FolderRole = "data" | "inbox";

export function isFileSystemAccessSupported(): boolean {
  return typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = run(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function loadHandle(role: FolderRole): Promise<FileSystemDirectoryHandle | null> {
  const value = await withStore<unknown>("readonly", (s) => s.get(role));
  return value instanceof FileSystemDirectoryHandle ? value : null;
}

export async function saveHandle(role: FolderRole, handle: FileSystemDirectoryHandle): Promise<void> {
  await withStore("readwrite", (s) => s.put(handle, role));
}

export async function forgetHandle(role: FolderRole): Promise<void> {
  await withStore("readwrite", (s) => s.delete(role));
}

export async function pickFolder(role: FolderRole): Promise<FileSystemDirectoryHandle | null> {
  try {
    return await window.showDirectoryPicker!({
      id: role === "data" ? "fitcore-data" : "fitcore-inbox",
      mode: "readwrite",
      startIn: "documents",
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return null;
    throw error;
  }
}

export async function hasPermission(handle: FileSystemDirectoryHandle): Promise<boolean> {
  return (await handle.queryPermission({ mode: "readwrite" })) === "granted";
}

/** Must be called from a click: browsers only show the permission prompt after a user gesture. */
export async function requestPermission(handle: FileSystemDirectoryHandle): Promise<boolean> {
  return (await handle.requestPermission({ mode: "readwrite" })) === "granted";
}
