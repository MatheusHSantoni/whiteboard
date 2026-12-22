<<<<<<< HEAD
import { isImportableBoard, isShapeList, MAX_BACKUP_BYTES, type Shape } from "../types/shapes";
import { validateBoardImages } from "./boardImage";
import { createLocalBoard, deleteLocalBoard, listLocalBoards, revisionStorage, type BoardSummary } from "./storage";
=======
import { isShapeList, type Shape } from "../types/shapes";
import { versions, listTrash, restoreLocalBoard, updateLocalBoard, type Snapshot, createLocalBoard, deleteLocalBoard, listLocalBoards, loadBoard, saveBoard, type BoardSummary } from "./storage";
>>>>>>> origin/main
export type { BoardSummary } from "./storage";

const BACKUP_VERSION = 1;

export interface BoardStorage {
  remove: () => Promise<void>;
  load: () => Promise<Shape[]>;
  save: (shapes: Shape[]) => Promise<void>;
}

export class BoardConflictError extends Error {}

async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch("/api/boards" + path, {
    method,
    headers: body === undefined ? undefined : {
      "Content-Type": "application/json",
      "X-Whiteboard": "1",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    const message = data?.error || "Não foi possível acessar o servidor.";
    if (method === "PUT" && response.status === 409) throw new BoardConflictError(message);
    throw new Error(message);
  }
  return response.json();
}

function serverStorage(id: string): BoardStorage {
  const path = "/" + id;
  let revision: number | undefined;
  return {
    async remove() {
      if (revision === undefined) throw new Error("Carregue o quadro antes de excluir.");
      await request(path, "DELETE", { revision });
    },
    async load() {
      revision = undefined;
      const board = await request<{ shapes: unknown; revision: number } | null>(path);
      if (!board || !isShapeList(board.shapes) || !Number.isSafeInteger(board.revision) || board.revision < 0) {
        throw new Error("O quadro salvo contém dados inválidos.");
      }
      revision = board.revision;
      return board.shapes;
    },
    async save(shapes) {
      const result = await request<{ revision: number }>(path, "PUT", { shapes, revision });
      revision = result.revision;
    },
  };
}

export const localLibrary = {
  list: listLocalBoards,
  trash: listTrash,
  restore: restoreLocalBoard,
  update: updateLocalBoard,
  versions,
  snapshot: (id: string, revision: number) => loadBoard("copy:" + id + ":" + revision),
  create: createLocalBoard,
<<<<<<< HEAD
  storage: (id: string): BoardStorage => revisionStorage(id, () =>
    new BoardConflictError("Outra aba salvou este quadro. Exporte suas alterações antes de recarregar.")),
=======
  storage: (id: string): BoardStorage => ({
    remove: () => deleteLocalBoard(id),
    load: () => loadBoard(id),
    save: (shapes) => saveBoard(shapes, id),
  }),
>>>>>>> origin/main
};

export const serverLibrary = {
  list: () => request<BoardSummary[]>(""),
  create: (name: string, shapes: Shape[]) => request<BoardSummary>("", "POST", { name, shapes }),
  storage: serverStorage,
  trash: () => request<BoardSummary[]>("/trash"),
  restore: (id: string) => request<void>("/" + id, "PATCH", { restore: true }),
  update: (board: BoardSummary) => request<void>("/" + board.id, "PATCH", { ...board, folder: board.folder ?? "", favorite: Boolean(board.favorite) }),
  versions: (id: string) => request<Snapshot[]>("/" + id + "/history"),
  snapshot: (id: string, revision: number) => request<Shape[]>("/" + id + "/history/" + revision),
};

export async function readBackup(file: File): Promise<Shape[]> {
<<<<<<< HEAD
  if (file.size > MAX_BACKUP_BYTES) throw new Error("O arquivo excede o limite de 50 MB.");
  const backup = JSON.parse(await file.text());
  const shapes: unknown = backup?.shapes;
  if (backup?.version !== BACKUP_VERSION || !isImportableBoard(shapes)) {
=======
  if (file.size > 50 * 1024 * 1024) throw new Error("O limite para importação é 50 MB.");
  const backup = JSON.parse(await file.text());
  const shapes: unknown = backup?.shapes;
  if (Array.isArray(shapes) && shapes.length > 100000) throw new Error("Limite de 100 mil elementos por importação.");
  if (backup?.version !== BACKUP_VERSION || !isShapeList(shapes)) {
>>>>>>> origin/main
    throw new Error("O arquivo não contém um quadro do Whiteboard.");
  }
  await validateBoardImages(shapes);
  return shapes;
}

export function downloadBackup(shapes: Shape[]) {
  const backup = { version: BACKUP_VERSION, shapes };
  const blob = new Blob([JSON.stringify(backup)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "board.whiteboard.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
