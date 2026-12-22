import { isImportableBoard, isShapeList, MAX_BACKUP_BYTES, type Shape } from "../types/shapes.ts";
import { validateBoardImages } from "./boardImage.ts";
import { versions, listTrash, recoverBoard, updateLocalBoard, type Snapshot, loadBoard, createLocalBoard, listLocalBoards, revisionStorage, type BoardSummary } from "./storage.ts";
export type { BoardSummary } from "./storage.ts";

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
  restore: (id: string) => recoverBoard(id),
  purge: (id: string) => recoverBoard(id, true),
  update: updateLocalBoard,
  versions,
  snapshot: (id: string, revision: number) => loadBoard("copy:" + id + ":" + revision),
  create: createLocalBoard,
  storage: (id: string): BoardStorage => revisionStorage(id, () =>
    new BoardConflictError("Outra aba salvou este quadro. Exporte suas alterações antes de recarregar.")),
};

export const serverLibrary = {
  list: () => request<BoardSummary[]>(""),
  create: (name: string, shapes: Shape[]) => request<BoardSummary>("", "POST", { name, shapes }),
  storage: serverStorage,
  trash: () => request<BoardSummary[]>("/trash"),
  restore: (id: string) => request<void>("/" + id, "PATCH", { restore: true }),
  purge: (id: string) => request<void>("/" + id + "?purge=1", "DELETE", {}),
  update: (id: string, changes: Partial<Omit<BoardSummary, "id">>) => request<void>("/" + id, "PATCH", changes),
  versions: (id: string) => request<Snapshot[]>("/" + id + "/history"),
  snapshot: (id: string, revision: number) => request<Shape[]>("/" + id + "/history/" + revision),
};

export async function readBackup(file: File): Promise<Shape[]> {
  if (file.size > MAX_BACKUP_BYTES) throw new Error("O arquivo excede o limite de 50 MB.");
  const backup = JSON.parse(await file.text());
  const shapes: unknown = backup?.shapes;
  if (backup?.version !== BACKUP_VERSION || !isImportableBoard(shapes)) {
    throw new Error("O arquivo não contém um quadro do Whiteboard.");
  }
  await validateBoardImages(shapes);
  return shapes;
}

export async function downloadBackup(shapes: Shape[]) {
  if (shapes.length > 50_000) throw new Error("O JSON aceita até 50.000 elementos. Divida o quadro antes de exportar.");
  if (!isImportableBoard(shapes)) throw new Error("O quadro contém elementos que não podem ser restaurados. Revise o conteúdo antes de exportar.");
  const backup = { version: BACKUP_VERSION, shapes };
  const blob = new Blob([JSON.stringify(backup)], { type: "application/json" });
  if (blob.size > MAX_BACKUP_BYTES) throw new Error("O JSON excede 50 MiB. Divida o quadro ou reduza o tamanho das imagens.");
  await validateBoardImages(shapes);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "board.whiteboard.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
