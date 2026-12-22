import { useEffect, useRef, useState } from "react";
import { isImportableBoard, MAX_BACKUP_BYTES } from "../types/shapes";
import { validateBoardImages } from "../utils/boardImage";
import {
  importBoards, snapshotBoards, archiveBackup, archiveDue, backupDates, clearBackups, loadBackup, requestPersistence,
  type BoardSummary,
} from "../utils/storage";

const picker = (window as Window & {
  showSaveFilePicker?: (options: { suggestedName: string }) => Promise<FileSystemFileHandle>;
}).showSaveFilePicker;

/** Gera o backup dos quadros restauráveis e informa pelo nome os que ficaram de fora. */
async function libraryFile() {
  const all = await snapshotBoards();
  const valid = ({ name, shapes }: (typeof all)[number]) => !!name.trim() && name.length <= 100 && isImportableBoard(shapes);
  const boards = all.filter(valid);
  const skipped = all.filter(board => !valid(board)).map(({ name }) => name.trim() || "Sem nome");
  if (!boards.length || boards.length > 10000) throw new Error("Selecione de 1 a 10.000 quadros ativos para exportar.");
  const blob = new Blob([JSON.stringify({ version: 1, boards })], { type: "application/json" });
  if (blob.size > MAX_BACKUP_BYTES) throw new Error("A cópia excede 50 MB. Exporte cada quadro separadamente.");
  for (const { shapes } of boards) await validateBoardImages(shapes);
  const note = skipped.length ? " Fora do backup (dados que não podem ser restaurados): " + skipped.join(", ") + "." : "";
  return { blob, note };
}

export function useLibraryBackup(enabled: boolean) {
  const [file, setFile] = useState<FileSystemFileHandle>();
  const [status, setStatus] = useState("");
  const [dates, setDates] = useState<number[]>([]);
  const [warning, setWarning] = useState("");
  const [persistent, setPersistent] = useState(true);
  useEffect(() => {
    if (!enabled) return;
    void requestPersistence().then(setPersistent);
    function refresh() {
      void backupDates().then(setDates).catch(() => setStatus("Histórico de backups indisponível."));
      void navigator.storage?.estimate?.().then(({ usage, quota }) => {
        setWarning(quota && usage && usage >= quota * .8
          ? "Armazenamento local com " + Math.round(usage / quota * 100) + "% de uso. Baixe um backup e libere espaço." : "");
      }).catch(() => {});
    }
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("whiteboard-saved", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("whiteboard-saved", refresh);
    };
  }, [enabled]);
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
        const { blob, note } = await libraryFile();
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
        if (active) {
          setStatus("Cópia salva às " + new Date().toLocaleTimeString() + "." + note);
          try {
            if (await archiveDue()) {
              await archiveBackup(blob);
              setDates(await backupDates());
            }
          } catch { setStatus("Arquivo salvo. Sem espaço para manter a versão local. Verifique o armazenamento." + note); }
        }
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
    function otherTab(event: StorageEvent) {
      if (event.key === "whiteboard:last-write") schedule();
    }
    window.addEventListener("storage", otherTab);
    window.addEventListener("whiteboard-saved", schedule);
    return () => {
      active = false;
      window.removeEventListener("storage", otherTab);
      clearTimeout(timer);
      window.removeEventListener("whiteboard-saved", schedule);
    };
  }, [file]);
  return { file, setFile, status, setStatus, dates, setDates, warning, persistent };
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
  async function run(task: () => Promise<string | void>, success = "") {
    setMessage("");
    setBusy(true);
    try {
      setMessage(await task() || success);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Falha na operação.");
    } finally { setBusy(false); }
  }

  async function restore(file: Blob) {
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
    {auto.warning && <p role="alert">{auto.warning}</p>}
    {!auto.persistent && !picker && <small>O navegador pode apagar os quadros deste site se faltar espaço. Use “Baixar todos os quadros ativos” para guardar backups.</small>}
    <small aria-live="polite">{auto.status || (auto.dates.length
      ? "Último backup automático em " + new Date(auto.dates[0]).toLocaleString("pt-BR")
      : "Sem backup automático neste navegador.")}</small>
    <dialog className="board-dialog" aria-label="Backups" ref={dialog}
      onKeyDown={(event) => event.stopPropagation()}>
      <h2>Backups</h2>
      <fieldset disabled={busy} style={{ display: "grid", gap: 10, border: 0, padding: 0, minWidth: 0 }}>
        {board && <>
          <button type="button" onClick={() => void run(async () => {
            const { blob, note } = await libraryFile();
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "whiteboard-" + new Date().toISOString().slice(0, 10) + ".json";
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
            return note.trim();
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
          <small>Enquanto esta aba estiver aberta, o backup atualiza o arquivo escolhido e mantém neste navegador até três cópias, no máximo uma a cada 10 minutos. A lixeira fica de fora.</small>
          <button type="button" onClick={() => void run(async () => {
            if (auto.file) auto.setFile(undefined);
            else auto.setFile(await picker.call(window, { suggestedName: "whiteboard-auto.json" }));
            auto.setStatus("");
          })}>{auto.file ? "Parar backup automático" : "Ativar backup automático"}</button>
          {auto.status && <small>{auto.status}</small>}
        </>}
        {!!auto.dates.length && <section>
          <strong>Cópias automáticas neste navegador</strong>
          <p>Restaurar cria novos quadros e preserva os atuais.</p>
          {auto.dates.map(time => <button key={time} type="button" onClick={() => void run(async () => {
            const blob = await loadBackup(time);
            if (!blob) throw new Error("Cópia expirada. Reabra a página.");
            await restore(blob);
          }, "Cópia restaurada.")}>Restaurar · {new Date(time).toLocaleString("pt-BR")}</button>)}
          <button type="button" onClick={() => {
            if (window.confirm("Remover as cópias automáticas deste navegador? O arquivo externo será mantido.")) {
              void run(async () => { await clearBackups(); auto.setDates([]); }, "Cópias locais removidas.");
            }
          }}>Limpar cópias locais</button>
        </section>}
      </fieldset>
      {message && <p role="alert">{message}</p>}
      <button type="button" onClick={() => dialog.current?.close()}>Fechar</button>
    </dialog>
  </>;
}
