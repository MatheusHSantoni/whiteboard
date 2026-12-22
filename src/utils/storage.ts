import { isShapeList, type Shape } from "../types/shapes.ts";

const DATABASE = "whiteboard";
const STORE = "boards";
const BOARD_KEY = "default";
const SUMMARY_PREFIX = "summary:";
const LEGACY_REMOVED = SUMMARY_PREFIX + "legacy-removed";
const TRASH = "trash:";
const ARCHIVED = "archived:";

export type BoardSummary = { id: string; name: string; folder?: string; favorite?: boolean };
export type Snapshot = { revision: number; saved: number };

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function withBoardStore<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
  notify = true,
): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = operation(transaction.objectStore(STORE));
      // A requisição pode terminar antes de a transação confirmar todas as operações.
      transaction.oncomplete = () => {
        resolve(request.result);
        if (notify && mode === "readwrite" && typeof window !== "undefined") {
          window.dispatchEvent(new Event("whiteboard-saved"));
          try {
            // O evento storage é entregue somente às outras abas.
            localStorage.setItem("whiteboard:last-write", crypto.randomUUID());
          } catch { /* A gravação local já foi confirmada. */ }
        }
      };
      transaction.onabort = () => reject(transaction.error ?? new DOMException("A transação foi cancelada.", "AbortError"));
    });
  } finally {
    database.close();
  }
}

export async function loadBoard(id = BOARD_KEY): Promise<Shape[]> {
  const value: unknown = await withBoardStore("readonly", (store) => store.get(id));
  if (value === undefined) {
    if (id.startsWith("copy:")) throw new Error("A versão expirou. Reabra a biblioteca.");
    return [];
  }

  if (!isShapeList(value)) {
    throw new Error("O quadro salvo contém dados inválidos.");
  }

  return value;
}

export function revisionStorage(id: string, conflict: () => Error) {
  const key = "revision:" + id;
  let revision: number | undefined;
  return {
    async remove() {
      if (revision === undefined) throw conflict();
      await deleteLocalBoard(id, revision);
    },
    async load(): Promise<Shape[]> {
      let version = 0;
      const shapes = await withBoardStore("readonly", (store) => {
        const current = store.get(key);
        current.onsuccess = () => { version = current.result ?? 0; };
        return store.get(id);
      });
      if (shapes !== undefined && !isShapeList(shapes)) throw new Error("Quadro inválido.");
      revision = version;
      return shapes ?? [];
    },
    async save(shapes: Shape[]) {
      // Gravar dados inválidos tornaria o quadro inteiro ilegível na próxima abertura.
      if (!isShapeList(shapes)) throw new Error("O quadro contém elementos inválidos e não foi salvo.");
      let stale = false;
      try {
        await withBoardStore("readwrite", (store) => {
          const metadata = store.getKey(id === BOARD_KEY ? LEGACY_REMOVED : SUMMARY_PREFIX + id);
          const current = store.get(key);
          current.onsuccess = () => {
            if (revision === undefined || (current.result ?? 0) !== revision ||
                (id === BOARD_KEY ? metadata.result !== undefined : metadata.result === undefined)) {
              stale = true;
              return store.transaction.abort();
            }
            writeWithHistory(store, id, shapes);
            store.put(revision + 1, key);
          };
          return current;
        });
        revision = (revision ?? 0) + 1;
      } catch (error) {
        if (stale) throw conflict();
        throw error;
      }
    },
  };
}

function advanceRevision(store: IDBObjectStore, id: string) {
  const current = store.get("revision:" + id);
  current.onsuccess = () => store.put((current.result ?? 0) + 1, "revision:" + id);
}

function writeWithHistory(store: IDBObjectStore, id: string, shapes: Shape[]) {
  const versions = store.get("versions:" + id);
  versions.onsuccess = () => {
    const list: Snapshot[] = versions.result ?? [];
    const now = Date.now();
    if (list.length && now - list[0].saved < 60000) { store.put(shapes, id); return; }
    const previous = store.get(id);
    previous.onsuccess = () => {
      store.put(shapes, id);
      if (!previous.result || !isShapeList(previous.result)) return;
      if (list.length >= 5) store.delete("copy:" + id + ":" + list.pop()!.revision);
      store.put(previous.result, "copy:" + id + ":" + now);
      store.put([{ saved: now, revision: now }, ...list], "versions:" + id);
    };
  };
}

export async function listLocalBoards(): Promise<BoardSummary[]> {
  const rows: Array<BoardSummary | true> = await withBoardStore("readonly", (store) =>
    store.getAll(IDBKeyRange.bound(SUMMARY_PREFIX, SUMMARY_PREFIX + "\uffff")),
  );
  const boards = rows.filter((row) => row !== true);
  const main = boards.find(row => row.id === BOARD_KEY);
  return rows.includes(true) ? boards : [main ?? { id: BOARD_KEY, name: "Board principal" }, ...boards.filter(row => row !== main)];
}

function boardId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

type BoardCopy = Omit<BoardSummary, "id"> & { shapes: Shape[] };

export async function importBoards(copies: BoardCopy[]): Promise<BoardSummary[]> {
  if (!copies.length || !copies.every((copy) => copy && typeof copy.name === "string" &&
      copy.name.trim() && copy.name.length <= 100 &&
      (copy.favorite === undefined || typeof copy.favorite === "boolean") &&
      (copy.folder === undefined || typeof copy.folder === "string") && isShapeList(copy.shapes))) {
    throw new Error("A cópia contém dados inválidos.");
  }
  const boards = copies.map(({ name, folder, favorite }) => ({
    id: boardId(), name: name.trim(), ...(folder && { folder }), ...(favorite && { favorite }),
  }));
  await withBoardStore("readwrite", (store) => {
    for (const [index, board] of boards.entries()) {
      store.add(copies[index].shapes, board.id);
      store.add(board, SUMMARY_PREFIX + board.id);
    }
    return store.getKey(boards[0].id);
  });
  return boards;
}

export async function createLocalBoard(name: string, shapes: Shape[]): Promise<BoardSummary> {
  return (await importBoards([{ name, shapes }]))[0];
}

async function changeBoard(id: string, action: (store: IDBObjectStore, board: BoardSummary) => void) {
  await withBoardStore("readwrite", (store) => {
    const removed = store.get(LEGACY_REMOVED);
    const request = store.get(SUMMARY_PREFIX + id);
    request.onsuccess = () => {
      if (id === BOARD_KEY ? removed.result : !request.result) return store.transaction.abort();
      action(store, request.result ?? { id, name: "Quadro principal" });
    };
    return request;
  });
}

export function deleteLocalBoard(id: string, expected?: number) {
  return changeBoard(id, (store, board) => {
    const revision = store.get("revision:" + id);
    const data = store.get(id);
    data.onsuccess = () => {
      if (expected !== undefined && (revision.result ?? 0) !== expected) return store.transaction.abort();
      store.add(data.result ?? [], ARCHIVED + id);
      store.add(board, TRASH + id);
      advanceRevision(store, id);
      store.delete(id);
      store.delete(SUMMARY_PREFIX + id);
      if (id === BOARD_KEY) store.put(true, LEGACY_REMOVED);
    };
  });
}

export function listTrash(): Promise<BoardSummary[]> {
  return withBoardStore("readonly", (store) => store.getAll(IDBKeyRange.bound(TRASH, TRASH + "\uffff")));
}

export async function recoverBoard(id: string, purge = false) {
  await withBoardStore("readwrite", (store) => {
    const metadata = store.get(TRASH + id);
    const legacy = store.get("trash-data:" + id);
    const data = store.get(ARCHIVED + id);
    data.onsuccess = () => {
      const shapes = data.result ?? legacy.result;
      if (!metadata.result || (!purge && !isShapeList(shapes))) return store.transaction.abort();
      if (!purge) {
        store.add(shapes, id);
        store.add(metadata.result, SUMMARY_PREFIX + id);
        if (id === BOARD_KEY) store.delete(LEGACY_REMOVED);
      }
      if (purge) {
        const prefix = "copy:" + id + ":";
        store.delete(IDBKeyRange.bound(prefix, prefix + "\uffff"));
        store.delete("versions:" + id);
      }
      store.delete("trash-data:" + id);
      store.delete(TRASH + id);
      store.delete(ARCHIVED + id);
    };
    return data;
  });
}

export async function snapshotBoards(): Promise<BoardCopy[]> {
  const copies: BoardCopy[] = [];
  await withBoardStore("readonly", (store) => {
    const rows = store.getAll(IDBKeyRange.bound(SUMMARY_PREFIX, SUMMARY_PREFIX + "\uffff"));
    rows.onsuccess = () => {
      const boards: BoardSummary[] = rows.result.filter((item) => item !== true);
      if (!rows.result.includes(true) && !boards.some(({ id }) => id === BOARD_KEY)) {
        boards.unshift({ id: BOARD_KEY, name: "Quadro principal" });
      }
      for (const { id, ...metadata } of boards) {
        const data = store.get(id);
        data.onsuccess = () => copies.push({ ...metadata, shapes: data.result ?? [] });
      }
    };
    return rows;
  });
  return copies;
}

export const versions = (id: string): Promise<Snapshot[]> =>
  withBoardStore<Snapshot[]>("readonly", store => store.get("versions:" + id)).then(rows => rows ?? []);

let persistence: Promise<boolean> | undefined;
/** Pede ao navegador para não apagar o IndexedDB sob pressão de espaço. Resolve false sem a API. */
export function requestPersistence() {
  return persistence ??= (async () => {
    const storage = globalThis.navigator?.storage;
    if (!storage?.persist) return false;
    try { return await storage.persisted() || await storage.persist(); } catch { return false; }
  })();
}

const backupKeys = IDBKeyRange.bound("backup:", "backup:\uffff");
export async function archiveBackup(blob: Blob) {
  return withBoardStore("readwrite", store => {
    store.put(blob, "backup:" + Date.now());
    const keys = store.getAllKeys(backupKeys);
    keys.onsuccess = () => {
      for (const key of keys.result.slice(0, -3)) store.delete(key);
    };
    return keys;
  }, false);
}

export const backupDates = () => withBoardStore("readonly", store => store.getAllKeys(backupKeys))
  .then(keys => keys.reverse().map(key => Number(String(key).slice(7))));

const ARCHIVE_INTERVAL = 10 * 60_000;
/** A cópia interna é limitada a uma a cada 10 minutos e evita o armazenamento quase cheio. */
export async function archiveDue() {
  const [last] = await backupDates();
  if (last && Date.now() - last < ARCHIVE_INTERVAL) return false;
  const estimate = await globalThis.navigator?.storage?.estimate?.().catch(() => undefined);
  return !estimate?.quota || (estimate.usage ?? 0) <= estimate.quota * .7;
}

export const loadBackup = (time: number) =>
  withBoardStore<Blob | undefined>("readonly", store => store.get("backup:" + time));
export const clearBackups = () => withBoardStore("readwrite", store => store.delete(backupKeys), false);

export async function updateLocalBoard(id: string, changes: Partial<Omit<BoardSummary, "id">>) {
  if (changes.name !== undefined && (!changes.name.trim() || changes.name.length > 100)) throw new Error("Nome inválido.");
  const name = changes.name?.trim();
  return changeBoard(id, (store, board) => store.put({ ...board, ...changes, ...(name && { name }) }, SUMMARY_PREFIX + id));
}
