import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { localLibrary, serverLibrary, type BoardSummary } from "../utils/boardLibrary";
import { recoverBoard, type Snapshot } from "../utils/storage";
import type { Shape } from "../types/shapes";
import "./Catalog.css";

type Library = typeof localLibrary | typeof serverLibrary;
type Props = {
  library: Library;
  locked: boolean;
  onRefresh: (boards: BoardSummary[], id?: string) => void;
};

function Preview({ library, id, revision }: { library: Library; id: string; revision?: number }) {
  const [items, setItems] = useState<Shape[]>([]);
  const [failed, setFailed] = useState(false);
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    let active = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const load = revision === undefined ? library.storage(id).load() : library.snapshot(id, revision);
      load.then(shapes => {
        if (active) setItems(shapes.slice(0, 80));
      }).catch(() => { if (active) setFailed(true); });
    });
    observer.observe(ref.current!);
    return () => { active = false; observer.disconnect(); };
  }, [id, library, revision]);
  if (failed) return <small>Prévia indisponível. Reabra a biblioteca.</small>;
  const x = Math.min(...items.map(i => i.x));
  const y = Math.min(...items.map(i => i.y));
  const width = Math.max(300, ...items.map(i => i.x - x + ("width" in i ? i.width ?? 200 : 100)));
  const height = Math.max(180, ...items.map(i => i.y - y + ("height" in i ? i.height : 100)));
  return <svg ref={ref} aria-hidden="true" viewBox={items.length ? [x-20,y-20,width+40,height+40].join(" ") : "0 0 300 180"}>
    {items.map(i => {
      const style = { stroke: i.color ?? "#393853", fill: i.noFill ? "none" : i.fillColor ?? "#eeeaff", strokeWidth: 2 };
      switch (i.type) {
        case "square": return <rect key={i.id} x={i.x} y={i.y} width={i.size} height={i.size} {...style}/>;
        case "rectangle": return <rect key={i.id} x={i.x} y={i.y} width={i.width} height={i.height} {...style}/>;
        case "circle": return <circle key={i.id} cx={i.x} cy={i.y} r={i.radius} {...style}/>;
        case "text": return <text key={i.id} x={i.x} y={i.y} dominantBaseline="hanging" fill={i.color} fontSize={i.fontSize}>{i.text.slice(0,60)}</text>;
        case "image": return <image key={i.id} x={i.x} y={i.y} width={i.width} height={i.height} href={i.src}/>;
        case "line": case "arrow": return <line key={i.id} x1={i.x} y1={i.y} x2={i.x+i.dx} y2={i.y+i.dy} {...style}/>;
        case "pencil": case "marker": return <polyline key={i.id} transform={`translate(${i.x} ${i.y})`} points={i.points.join(" ")} {...style} fill="none" strokeWidth={i.strokeWidth}/>;
      }
    })}
  </svg>;
}

export function Catalog({ library, locked, onRefresh }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [items,setItems] = useState<BoardSummary[]>([]);
  const [archive,setArchive] = useState(false);
  const [query,setQuery] = useState("");
  const [folder,setFolder] = useState("");
  const [fav,setFav] = useState(false);
  const [reverse,setReverse] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [history,setHistory] = useState<{id: string; rows: Snapshot[]}>();
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await task(); }
    catch (err) { setError(err instanceof Error ? err.message : "Tente novamente."); }
    finally { setBusy(false); }
  }
  function browse(trash: boolean) {
    void run(async () => {
      setItems(trash ? await library.trash() : await library.list());
      setArchive(trash);
      setHistory(undefined);
      setQuery("");
      setFolder("");
      setFav(false);
    });
  }
  async function refresh(id?: string) {
    const rows = await library.list();
    setItems(archive ? await library.trash() : rows);
    onRefresh(rows, id);
    if (id) dialog.current?.close();
  }
  function update(id: string, changes: Partial<Omit<BoardSummary, "id">>) {
    void run(async () => { await library.update(id, changes); await refresh(); });
  }
  function copy(board: BoardSummary, revision?: number) {
    void run(async () => {
      const shapes = revision === undefined ? await library.storage(board.id).load() : await library.snapshot(board.id,revision);
      const created = await library.create(((revision === undefined ? "Cópia · " : "Recuperado · ") + board.name).slice(0,100), shapes);
      await refresh(created.id);
    });
  }
  const filtered = items.filter(b => (!fav || b.favorite) && (!folder || b.folder === folder) &&
    b.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    .sort((a,b) => (reverse ? -1 : 1) * a.name.localeCompare(b.name,"pt-BR"));
  return <>
    <button type="button" disabled={locked} onClick={() => {
      dialog.current?.showModal();
      browse(false);
    }}>Biblioteca e lixeira</button>
    {createPortal(<dialog ref={dialog} aria-label="Biblioteca" className="wb-catalog">
      <header><strong>Biblioteca</strong><button type="button" onClick={() => dialog.current?.close()}>Fechar</button></header>
      <fieldset disabled={busy || locked}>
        <nav>
          <button type="button" onClick={() => browse(!archive)}>{archive ? "Voltar aos quadros" : "Lixeira"}</button>
          <input type="search" placeholder="Buscar quadro" aria-label="Buscar quadro" value={query} onChange={e => setQuery(e.target.value)}/>
          <select aria-label="Filtrar pasta" value={folder} onChange={e => setFolder(e.target.value)}>
            <option value="">Todas as pastas</option>
            {[...new Set(items.map(b => b.folder).filter(Boolean))].map(f => <option key={f}>{f}</option>)}
          </select>
          <button type="button" aria-pressed={fav} onClick={() => setFav(!fav)}>★ Favoritos</button>
          <button type="button" onClick={() => setReverse(!reverse)}>{reverse ? "Z → A" : "A → Z"}</button>
        </nav>
        {archive && <h3>Lixeira</h3>}
        {error && <p role="alert">{error}</p>}
        {!filtered.length && <p>{busy ? "Carregando…" : "Nenhum quadro encontrado."}</p>}
        <section>
          {filtered.map(b => <article key={b.id}>
            {!archive && <Preview library={library} id={b.id}/>}
            <strong>{b.name}</strong><small>{b.folder || "Sem pasta"}</small>
            {archive ? <><button type="button" onClick={() => void run(async () => { await library.restore(b.id); await refresh(b.id); })}>Restaurar</button>
              {library === localLibrary && <button type="button" onClick={() => {
                if (window.confirm('Excluir definitivamente "' + b.name + '"?')) void run(async () => {
                  await recoverBoard(b.id, true);
                  await refresh();
                });
              }}>Excluir definitivamente</button>}</> :
              <>
                <button type="button" onClick={() => void run(() => refresh(b.id))}>Abrir</button>
                <button type="button" aria-label="Favorito" aria-pressed={!!b.favorite} onClick={() => update(b.id,{favorite:!b.favorite})}>{b.favorite ? "★" : "☆"}</button>
                <button type="button" onClick={() => copy(b)}>Duplicar</button>
                <button type="button" onClick={() => {
                  const name = window.prompt("Nome do quadro", b.name)?.trim();
                  if (name) update(b.id,{name:name.slice(0,100)});
                }}>Renomear</button>
                <button type="button" onClick={() => {
                  const value = window.prompt("Pasta (deixe vazio para remover)", b.folder ?? "");
                  if (value !== null) update(b.id,{folder:value.trim().slice(0,60)});
                }}>Pasta</button>
                <button type="button" aria-expanded={history?.id === b.id} onClick={() => history?.id === b.id
                  ? setHistory(undefined) : void run(async () => setHistory({id:b.id,rows:await library.versions(b.id)}))}>Versões</button>
                {history?.id === b.id && <div className="version-list">
                  <small>{history.rows.length ? "Até cinco versões automáticas. A prévia mostra os primeiros 80 elementos." : "Ainda sem versões anteriores."}</small>
                  {history.rows.map(v => <details key={v.revision}>
                    <summary>{new Date(v.saved).toLocaleString("pt-BR")}</summary>
                    <Preview library={library} id={b.id} revision={v.revision}/>
                    <button type="button" onClick={() => copy(b,v.revision)}>Recuperar como cópia</button>
                  </details>)}
                </div>}
              </>}
          </article>)}
        </section>
      </fieldset>
    </dialog>,document.body)}
  </>;
}
