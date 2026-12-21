import { isShapeList, type Shape } from "../types/shapes.ts";

const DATABASE = "whiteboard";
const STORE = "boards";
const BOARD_KEY = "default";
const SUMMARY_PREFIX = "summary:";
const LEGACY_REMOVED = SUMMARY_PREFIX + "legacy-removed";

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
      transaction.oncomplete = () => resolve(request.result);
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

    };
    return request;
  });
}

export async function listLocalBoards(): Promise<BoardSummary[]> {
  const rows: Array<BoardSummary | true> = await withBoardStore("readonly", (store) =>
    store.getAll(IDBKeyRange.bound(SUMMARY_PREFIX, SUMMARY_PREFIX + "\uffff")),
  );
  const boards = rows.filter((row) => row !== true);
  const main = boards.find(row => row.id === BOARD_KEY);
  return rows.includes(true) ? boards : [main ?? { id: BOARD_KEY, name: "Board principal" }, ...boards.filter(row => row !== main)];
}

export async function createLocalBoard(name: string, shapes: Shape[]): Promise<BoardSummary> {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  const board = { id, name };
  await withBoardStore("readwrite", (store) => {
    store.add(shapes, id);
    return store.add(board, SUMMARY_PREFIX + id);
  });
  return board;
}

export async function deleteLocalBoard(id: string): Promise<void> {
  await withBoardStore("readwrite", (store) => {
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
    };
    return request;
  });
}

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
}
