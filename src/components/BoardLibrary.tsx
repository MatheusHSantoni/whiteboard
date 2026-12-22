import { useEffect, useMemo, useState, type FormEvent } from "react";
<<<<<<< HEAD
import { starter } from "../utils/starters";
=======
import { Catalog } from "./Catalog";
>>>>>>> origin/main
import { Editor } from "../Editor";
import { BoardManager, useLibraryBackup } from "./BoardManager";
import { localLibrary, readBackup, serverLibrary, type BoardSummary } from "../utils/boardLibrary";

export default function BoardLibrary({ server }: { server: boolean }) {
  const library = server ? serverLibrary : localLibrary;
  const auto = useLibraryBackup();
  const [boards, setBoards] = useState<BoardSummary[]>([]);
  const [activeId, setActiveId] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [created, setCreated] = useState<BoardSummary>();
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [error, setError] = useState("");
  const storage = useMemo(() => library.storage(activeId), [activeId, library]);

  useEffect(() => {
    let active = true;
    library.list().then((items) => {
      if (!active) return;
      setBoards(items.map((item) => !server && item.id === "default" && item.name === "Board principal"
        ? { ...item, name: "Quadro principal" }
        : item));
      setActiveId(items[0]?.id ?? "");
    }).catch(() => {
      if (active) setLoadError(true);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [attempt, library, server]);

  async function addBoard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreated(undefined);
    const form = event.currentTarget;
    const fields = new FormData(form);
    const name = String(fields.get("name") ?? "").trim();
    if (!name) {
      setError("Digite um nome para o quadro.");
      return;
    }
    const project = String(fields.get("project") ?? "").trim();
    const title = project ? project + " / " + name : name;
    if (title.length > 100) return setError("Use até 100 caracteres para projeto e nome juntos.");
    const file = fields.get("backup");
    setCreating(true);
    setError("");
    try {
      const shapes = file instanceof File && file.name ? await readBackup(file) : starter(String(fields.get("template")));
      const board = await library.create(title, shapes);
      setBoards((previous) => [board, ...previous]);
      setActiveId((previous) => previous || board.id);
      setCreated(board);
      form.reset();
    } catch (failure) {
      setError(failure instanceof SyntaxError ? "O arquivo não contém um quadro do Whiteboard." :
        failure instanceof Error ? failure.message : "Não foi possível criar o quadro.");
    } finally {
      setCreating(false);
    }
  }

  async function deleteBoard() {
    const board = boards.find(({ id }) => id === activeId);
<<<<<<< HEAD
    if (!board || !window.confirm(server ? `Excluir o quadro "${board.name}"? Essa ação é permanente.` :
      `Mover o quadro "${board.name}" para a lixeira?`)) return;
=======
    if (!board || !window.confirm(`Excluir o quadro “${board.name}”? Você poderá restaurá-lo na lixeira.`)) return;
>>>>>>> origin/main

    setDeleting(true);
    setDeleteError("");
    try {
      await storage.remove();
      const remaining = boards.filter(({ id }) => id !== board.id);
      setCreated(undefined);
      setBoards(remaining);
      setActiveId(remaining[0]?.id ?? "");
    } catch (failure) {
      setDeleteError(failure instanceof Error ? failure.message : "Não foi possível excluir o quadro. Tente novamente.");
    } finally {
      setDeleting(false);
    }
  }

  const activeBoard = boards.find(({ id }) => id === activeId);

  async function refresh() {
    const items = await localLibrary.list();
    setBoards(items.map((item) => item.id === "default" && item.name === "Board principal"
      ? { ...item, name: "Quadro principal" } : item));
    setActiveId((id) => items.some((item) => item.id === id) ? id : items[0]?.id ?? "");
    setCreated(undefined);
  }

  const projects = new Map<string, BoardSummary[]>();
  for (const board of boards) {
    const split = board.name.indexOf(" / ");
    const project = split > 0 ? board.name.slice(0, split) : "";
    if (!projects.has(project)) projects.set(project, []);
    projects.get(project)!.push(board);
  }

  function navigation(locked: boolean) {
    return (
      <>
        {boards.length > 0 && (
          <label>
            <span className="board-picker-label">Meus quadros</span>
            <select value={activeId} disabled={locked || creating || deleting} onChange={(event) => {
              setDeleteError("");
              setCreated(undefined);
              setActiveId(event.target.value);
            }}>
              {Array.from(projects, ([project, items]) => {
                const options = items.map(({ id, name }) => <option key={id} value={id}>{name}</option>);
                return project ? <optgroup key={project} label={project}>{options}</optgroup> : options;
              })}
            </select>
          </label>
        )}
        <details open={boards.length === 0 ? true : undefined}>
          <summary aria-label="Novo quadro">
            <svg className="menu-symbol" aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M8 2v12M2 8h12" />
            </svg>
            Novo<span className="board-new-suffix"> quadro</span>
          </summary>
<<<<<<< HEAD
          <form className="board-library" style={{ maxHeight: "calc(100dvh - 88px)", overflowY: "auto" }} onSubmit={(event) => void addBoard(event)}>
            <label>Projeto (opcional)<input name="project" list="projects" maxLength={70} disabled={creating || deleting} /></label>
            <datalist id="projects">{[...projects.keys()].filter(Boolean).map(name => <option key={name} value={name} />)}</datalist>
=======
          <form className="board-library" onSubmit={(event) => void addBoard(event)}>
            <Catalog library={library} locked={locked || creating || deleting}
              onRefresh={(items, id) => {
                setBoards(items);
                setCreated(undefined);
                setActiveId(current => id ?? (items.some(item => item.id === current) ? current : items[0]?.id ?? ""));
              }} />
>>>>>>> origin/main
            <label>Nome <input name="name" required maxLength={100} disabled={creating || deleting} /></label>
            <label>Modelo para quadro sem arquivo
              <select name="template" disabled={creating || deleting}>
                <option value="">Em branco</option>
                <option value="dev">Dev · Arquitetura</option>
                <option value="qa">QA · Caso de teste e bug</option>
              </select>
            </label>
            <label>Importar arquivo (opcional) <input name="backup" type="file" accept=".json" disabled={creating || deleting} /></label>
            <button disabled={creating || deleting}>{creating ? "Criando…" : "Criar quadro"}</button>
            {created && (
              <div className="board-created">
                <span role="status">Quadro “{created.name}” criado.</span>
                {activeId !== created.id && (
                  <button type="button" disabled={locked || creating || deleting} onClick={() => {
                    setDeleteError("");
                    setActiveId(created.id);
                    setCreated(undefined);
                  }}>Abrir</button>
                )}
              </div>
            )}
            {error && <p role="alert" className="message">{error}</p>}
            {!server && <BoardManager board={activeBoard} disabled={locked || creating || deleting}
              onRefresh={refresh} auto={auto} />}
          </form>
        </details>
      </>
    );
  }

  if (activeBoard) return (
    <Editor
      key={activeId}
      boardId={activeId}
      boardName={activeBoard.name}
      storage={storage}
      server={server}
      deleting={deleting}
      deleteDisabled={creating || deleting}
      deleteError={deleteError}
      onDeleteBoard={() => void deleteBoard()}
      navigation={navigation}
    />
  );

  return (
    <main className="app">
      <h1>Whiteboard</h1>
      {loading ? <p role="status">Carregando quadros…</p> : loadError ? (
        <div className="message">
          <p role="alert">Não foi possível carregar seus quadros.</p>
          <button onClick={() => {
            setLoading(true);
            setLoadError(false);
            setAttempt((previous) => previous + 1);
          }}>Tentar novamente</button>
        </div>
      ) : <div className="board-library">{navigation(false)}</div>}
    </main>
  );
}
