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
): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = operation(transaction.objectStore(STORE));
      // A requisição pode terminar antes de a transação confirmar todas as operações.
      transaction.oncomplete = () => {
        resolve(request.result);
        if (mode === "readwrite" && typeof window !== "undefined") window.dispatchEvent(new Event("whiteboard-saved"));
      };
      transaction.onabort = () => reject(transaction.error ?? new DOMException("A transação foi cancelada.", "AbortError"));
    });
  } finally {
    database.close();
  }
}

export async function loadBoard(id = BOARD_KEY): Promise<Shape[]> {
  const value: unknown = await withBoardStore("readonly", (store) => store.get(id));
  if (value === undefined) return [];

  if (!isShapeList(value)) {
    throw new Error("O quadro salvo contém dados inválidos.");
  }

  return value;
}

export function revisionStorage(id: string, conflict: () => Error) {
  const key = "revision:" + id;
  let revision: number | undefined;
  return {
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
            store.put(shapes, id);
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

export async function saveBoard(shapes: Shape[], id = BOARD_KEY): Promise<void> {
  await withBoardStore("readwrite", (store) => {
    // A checagem e a gravação compartilham a transação para não recriar um Board excluído.
    const metadata = id === BOARD_KEY ? LEGACY_REMOVED : SUMMARY_PREFIX + id;
    const request = store.getKey(metadata);
    request.onsuccess = () => {
      const exists = request.result !== undefined;
      if (id === BOARD_KEY ? exists : !exists) {
        store.transaction.abort();
        return;
      }
<<<<<<< HEAD
      store.put(shapes, id);
      advanceRevision(store, id);
=======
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

>>>>>>> origin/main
    };
    return request;
  });
}

export async function listLocalBoards(): Promise<BoardSummary[]> {
  const rows: Array<BoardSummary | true> = await withBoardStore("readonly", (store) =>
    store.getAll(IDBKeyRange.bound(SUMMARY_PREFIX, SUMMARY_PREFIX + "\uffff")),
  );
  const boards = rows.filter((row) => row !== true);
<<<<<<< HEAD
  return rows.includes(true) || boards.some(({ id }) => id === BOARD_KEY)
    ? boards : [{ id: BOARD_KEY, name: "Board principal" }, ...boards];
}

function boardId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export type BoardCopy = { name: string; shapes: Shape[] };

export async function importBoards(copies: BoardCopy[]): Promise<BoardSummary[]> {
  if (!copies.length || !copies.every((copy) => copy && typeof copy.name === "string" &&
      copy.name.trim() && copy.name.length <= 100 && isShapeList(copy.shapes))) {
    throw new Error("A cópia contém dados inválidos.");
  }
  const boards = copies.map(({ name }) => ({ id: boardId(), name: name.trim() }));
  await withBoardStore("readwrite", (store) => {
    for (const [index, board] of boards.entries()) {
      store.add(copies[index].shapes, board.id);
      store.add(board, SUMMARY_PREFIX + board.id);
    }
    return store.getKey(boards[0].id);
  });
  return boards;
=======
  const main = boards.find(row => row.id === BOARD_KEY);
  return rows.includes(true) ? boards : [main ?? { id: BOARD_KEY, name: "Board principal" }, ...boards.filter(row => row !== main)];
>>>>>>> origin/main
}

export async function createLocalBoard(name: string, shapes: Shape[]): Promise<BoardSummary> {
  return (await importBoards([{ name, shapes }]))[0];
}

async function changeBoard(id: string, action: (store: IDBObjectStore, board: BoardSummary) => void) {
  await withBoardStore("readwrite", (store) => {
<<<<<<< HEAD
    const removed = store.get(LEGACY_REMOVED);
    const request = store.get(SUMMARY_PREFIX + id);
    request.onsuccess = () => {
      if (id === BOARD_KEY ? removed.result : !request.result) return store.transaction.abort();
      action(store, request.result ?? { id, name: "Quadro principal" });
=======
    const request = store.get(SUMMARY_PREFIX + id);
    request.onsuccess = () => {
      const board = request.result ?? (id === BOARD_KEY ? { id, name: "Quadro principal" } : null);
      if (!board) return;
      const shapes = store.get(id);
      shapes.onsuccess = () => {
        if (id === BOARD_KEY && shapes.result === undefined) {
          const removed = store.get(LEGACY_REMOVED);
          removed.onsuccess = () => { if (!removed.result) store.put([], "trash-data:" + id); };
        } else store.put(shapes.result, "trash-data:" + id);
        store.put(board, "trash:" + id);
        store.delete(id);
        if (id === BOARD_KEY) store.put(true, LEGACY_REMOVED);
        store.delete(SUMMARY_PREFIX + id);
      };
>>>>>>> origin/main
    };
    return request;
  });
}

<<<<<<< HEAD
export function renameLocalBoard(id: string, name: string) {
  if (!name.trim() || name.length > 100) throw new Error("Nome inválido.");
  return changeBoard(id, (store, board) => store.put({ ...board, name: name.trim() }, SUMMARY_PREFIX + id));
}

export function deleteLocalBoard(id: string) {
  return changeBoard(id, (store, board) => {
    const data = store.get(id);
    data.onsuccess = () => {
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
    const data = store.get(ARCHIVED + id);
    data.onsuccess = () => {
      if (!metadata.result || data.result === undefined) return store.transaction.abort();
      if (!purge) {
        store.add(data.result, id);
        store.add(metadata.result, SUMMARY_PREFIX + id);
        if (id === BOARD_KEY) store.delete(LEGACY_REMOVED);
      }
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
      for (const { id, name } of boards) {
        const data = store.get(id);
        data.onsuccess = () => copies.push({ name, shapes: data.result ?? [] });
      }
    };
    return rows;
  });
  return copies;
=======
export const listTrash = (): Promise<BoardSummary[]> =>
  withBoardStore("readonly", store => store.getAll(IDBKeyRange.bound("trash:", "trash:\uffff")));
export const versions = (id: string): Promise<Snapshot[]> =>
  withBoardStore<Snapshot[]>("readonly", store => store.get("versions:" + id)).then(rows => rows ?? []);

export async function restoreLocalBoard(id: string) {
  await withBoardStore("readwrite", store => {
    const metadata = store.get("trash:" + id);
    metadata.onsuccess = () => {
      if (!metadata.result) return;
      const request = store.get("trash-data:" + id);
      request.onsuccess = () => {
        if (!isShapeList(request.result)) return store.transaction.abort();
        store.add(request.result, id);
        store.add(metadata.result, SUMMARY_PREFIX + id);
        if (id === BOARD_KEY) store.delete(LEGACY_REMOVED);
        store.delete("trash:" + id);
        store.delete("trash-data:" + id);
      };
    };
    return metadata;
  });
}

export async function updateLocalBoard(board: BoardSummary) {
  await withBoardStore("readwrite", store => {
    const metadata = store.getKey(board.id === BOARD_KEY ? LEGACY_REMOVED : SUMMARY_PREFIX + board.id);
    metadata.onsuccess = () => {
      if (board.id === BOARD_KEY ? !!metadata.result : !metadata.result) return store.transaction.abort();
      store.put(board, SUMMARY_PREFIX + board.id);
    };
    return metadata;
  });
>>>>>>> origin/main
}
