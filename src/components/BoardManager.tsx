import { useEffect, useRef, useState } from "react";
import { isImportableBoard, MAX_BACKUP_BYTES } from "../types/shapes";
import { validateBoardImages } from "../utils/boardImage";
import {
  importBoards, snapshotBoards,
  type BoardSummary,
} from "../utils/storage";

const picker = (window as Window & {
  showSaveFilePicker?: (options: { suggestedName: string }) => Promise<FileSystemFileHandle>;
}).showSaveFilePicker;

async function libraryFile() {
  const boards = await snapshotBoards();
  if (!boards.length || boards.length > 10000) throw new Error("Selecione de 1 a 10.000 quadros ativos para exportar.");
  if (boards.some(({ name, shapes }) => !name.trim() || name.length > 100 || !isImportableBoard(shapes))) {
    throw new Error("Um quadro não pode ser restaurado. O backup anterior foi preservado.");
  }
  const blob = new Blob([JSON.stringify({ version: 1, boards })], { type: "application/json" });
  if (blob.size > MAX_BACKUP_BYTES) throw new Error("A cópia excede 50 MB. Exporte cada quadro separadamente.");
  for (const { shapes } of boards) await validateBoardImages(shapes);
  return blob;
}

export function useLibraryBackup() {
  const [file, setFile] = useState<FileSystemFileHandle>();
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (!file) return;
    let timer: number;
    let writing = false;
    let pending = false;
    let active = true;
    async function save() {
      if (!file || !active) return;
      if (writing) { pending = true; return; }
      writing = true;
      try {
        const blob = await libraryFile();
        if (!active) return;
        const stream = await file.createWritable();
        try {
          await stream.write(blob);
          if (active) await stream.close();
          else await stream.abort();
        } catch (error) {
          await stream.abort().catch(() => undefined);
          throw error;
        }
        if (active) setStatus("Cópia salva às " + new Date().toLocaleTimeString());
      } catch (error) {
        if (active) setStatus(error instanceof Error ? error.message : "Falha na cópia automática.");
      } finally {
        writing = false;
        if (pending && active) { pending = false; schedule(); }
      }
    }
    function schedule() {
      clearTimeout(timer);
      timer = window.setTimeout(save, 2500);
    }
    void save();
    window.addEventListener("whiteboard-saved", schedule);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener("whiteboard-saved", schedule);
    };
  }, [file]);
  return { file, setFile, status, setStatus };
}

export function BoardManager({ board, disabled, onRefresh, auto }: {
  board?: BoardSummary;
  disabled: boolean;
  onRefresh: () => Promise<void>;
  auto: ReturnType<typeof useLibraryBackup>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function run(task: () => Promise<void>, success = "") {
    setMessage("");
    setBusy(true);
    try {
      await task();
      setMessage(success);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Falha na operação.");
    } finally { setBusy(false); }
  }

  async function restore(file: File) {
    if (file.size > MAX_BACKUP_BYTES) throw new Error("O limite é de 50 MB.");
    const data = JSON.parse(await file.text());
    if (data?.version !== 1 || !Array.isArray(data.boards) || !data.boards.length || data.boards.length > 10000) {
      throw new Error("Escolha um arquivo de backup de todos os quadros.");
    }
    for (const item of data.boards) {
      if (!isImportableBoard(item?.shapes)) throw new Error("O arquivo contém um quadro inválido.");
      await validateBoardImages(item.shapes);
    }
    await importBoards(data.boards);
    await onRefresh();
  }

  return <>
    <button type="button" disabled={disabled} onClick={() => {
      dialog.current?.showModal();
      setMessage('');
    }}>Backups</button>
    <dialog className="board-dialog" aria-label="Backups" ref={dialog}
      onKeyDown={(event) => event.stopPropagation()}>
      <h2>Backups</h2>
      <fieldset disabled={busy} style={{ display: "grid", gap: 10, border: 0, padding: 0, minWidth: 0 }}>
        {board && <>
          <button type="button" onClick={() => void run(async () => {
            const url = URL.createObjectURL(await libraryFile());
            const link = document.createElement("a");
            link.href = url;
            link.download = "whiteboard-" + new Date().toISOString().slice(0, 10) + ".json";
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
          })}>Baixar todos os quadros ativos</button>
        </>}
        <label>Restaurar backup como novos quadros
          <input type="file" accept=".json" onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void run(() => restore(file), "Backup restaurado.");
          }} />
        </label>
        {picker && <>
          <small>O backup automático atualiza o arquivo escolhido enquanto esta página estiver aberta. A lixeira fica de fora.</small>
          <button type="button" onClick={() => void run(async () => {
            if (auto.file) auto.setFile(undefined);
            else auto.setFile(await picker.call(window, { suggestedName: "whiteboard-auto.json" }));
            auto.setStatus("");
          })}>{auto.file ? "Parar backup automático" : "Ativar backup automático"}</button>
          {auto.status && <small>{auto.status}</small>}
        </>}
      </fieldset>
      {message && <p role="alert">{message}</p>}
      <button type="button" onClick={() => dialog.current?.close()}>Fechar</button>
    </dialog>
  </>;
}
