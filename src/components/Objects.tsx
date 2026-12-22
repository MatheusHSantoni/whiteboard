import { useState, type RefObject } from "react";
import { hasImageSignature, MAX_TEXT_LENGTH, type Shape } from "../types/shapes";
import { expandSelection } from "../utils/connectors";
import { regroup, stickyNotes } from "../utils/stickyNotes";
import "./Objects.css";

const names = {
  rectangle: "Retângulo", square: "Quadrado", circle: "Círculo", arrow: "Seta", line: "Linha",
  text: "Texto", marker: "Marca-texto", pencil: "Lápis", image: "Imagem",
};

export function objectName(shape: Shape) {
  return names[shape.type] + (shape.type === "text" ? " · " + shape.text : "");
}

type Props = {
  onClose: () => void;
  dialog: RefObject<HTMLDialogElement | null>;
  shapes: Shape[];
  selected: Set<string>;
  select: (ids: string[]) => void;
  replace: (shapes: Shape[]) => void;
  update: (id: string, fn: (shape: Shape) => Shape) => void;
  duplicate: () => void;
  disabled: boolean;
};

function Crop({ shape, update }: {shape: Extract<Shape, {type:"image"}>; update: Props["update"]}) {
  const [edges, setEdges] = useState([0, 0, 0, 0]);
  const [error, setError] = useState("");
  const [left, top, right, bottom] = edges;
  const width = (100-left-right)/100, height = (100-top-bottom)/100;
  async function apply() {
    try {
      const image = new Image();
      image.src = shape.src;
      await image.decode();
      const canvas = document.createElement("canvas");
      const w = width * image.width, h = height * image.height;
      // Mantém o formato de origem (JPEG/WebP comprimem fotos) e reduz a resolução até caber em 5 MB.
      const type = /^data:(image\/(?:jpeg|webp));/.exec(shape.src)?.[1] ?? "image/png";
      let ratio = Math.min(1, 4096 / Math.max(w,h));
      let src = "";
      for (let attempt = 0; attempt < 12 && !hasImageSignature(src); attempt++, ratio *= .8) {
        canvas.width = Math.max(1, Math.round(w*ratio));
        canvas.height = Math.max(1, Math.round(h*ratio));
        canvas.getContext("2d")!.drawImage(image, image.width*left/100, image.height*top/100, w, h, 0,0,canvas.width,canvas.height);
        src = canvas.toDataURL(type, .9);
      }
      if (!hasImageSignature(src)) throw new Error();
      update(shape.id, current => current === shape ? {
        ...shape, src, width: shape.width*width, height: shape.height*height,
      } : current);
      setEdges([0,0,0,0]);
      setError("");
    } catch {
      setError("Não foi possível recortar a imagem dentro do limite de 5 MB. Tente uma área menor.");
    }
  }
  return <section className="object-crop">
    <img src={shape.src} alt="Prévia do recorte" style={{ clipPath: `inset(${top}% ${right}% ${bottom}% ${left}%)` }}/>
    {["Esquerda","Topo","Direita","Base"].map((label, i) =>
      <label key={label}>{label}
        <input type="range" min={0} max={95-edges[(i+2)%4]} value={edges[i]}
          onChange={e => setEdges(edges.map((v,j) => i===j ? e.target.valueAsNumber : v))}/>
        {edges[i]}%
      </label>)}
    <button disabled={!edges.some(Boolean)} onClick={() => void apply()}>Recortar imagem</button>
    {error && <p role="alert">{error}</p>}
  </section>;
}

export default function Objects({dialog, onClose, shapes, selected, select, replace, update, duplicate, disabled}: Props) {
  const [query, setQuery] = useState("");
  const items = shapes.filter(s => selected.has(s.id));
  const others = shapes.filter(s => !selected.has(s.id));
  const single = items.length === 1 ? items[0] : null;
  const locked = items.some(s => s.locked);
  const noteOnly = items.length === 2 && stickyNotes(items).has(items[0].id);
  const patch = (changes: {locked: boolean}) =>
    replace(shapes.map(s => selected.has(s.id) ? {...s, ...changes} : s));
  return <dialog ref={dialog} onClose={onClose} aria-label="Objetos e camadas" className="objects-panel">
    <header><h2>Objetos e camadas</h2><button onClick={() => dialog.current?.close()}>Concluir</button></header>
    <input type="search" placeholder="Buscar por texto ou tipo" aria-label="Buscar objetos" value={query}
      onChange={e => setQuery(e.target.value)}/>
    <div className="objects-list">
      {shapes.map((shape, index) => {
        const name = objectName(shape);
        if (!name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) return null;
        return <label key={shape.id}>
          <input type="checkbox" checked={selected.has(shape.id)} onChange={event => {
            const ids = expandSelection(shapes, [shape.id]);
            const next = new Set(selected);
            for (const id of ids) {
              if (event.target.checked) next.add(id);
              else next.delete(id);
            }
            select([...next]);
          }}/>
          <span>{index+1}. {name}{shape.groupId && " · Grupo"}{shape.locked && " · Bloqueado"}</span>
        </label>;
      }).reverse()}
      {!shapes.length && <p>Desenhe no quadro para organizar suas camadas.</p>}
    </div>
    <p aria-live="polite">{items.length} selecionado(s). Use as setas no quadro para mover.</p>
    <div className="objects-actions">
      <button onClick={() => select([])}>Limpar seleção</button>
      <button disabled={disabled || !items.length} onClick={() => patch({locked: !locked})}>
        {locked ? "Desbloquear" : "Bloquear"}
      </button>
    </div>
    <fieldset disabled={disabled || !items.length || locked} className="objects-actions">
      <button onClick={duplicate}>Duplicar</button>
      <button onClick={() => replace([...others,...items])}>Trazer à frente</button>
      <button onClick={() => replace([...items,...others])}>Enviar ao fundo</button>
      <button disabled={items.length < 2 || noteOnly} onClick={() => replace(regroup(shapes, selected, crypto.randomUUID()))}>Agrupar</button>
      <button disabled={noteOnly || !items.some(s=>s.groupId)} onClick={() => replace(regroup(shapes, selected))}>Desagrupar</button>
      {single && single.type !== "arrow" && single.type !== "line" &&
        <button onClick={() => update(single.id, s => ({...s, rotation: ((s.rotation ?? 0)+90)%360}))}>Girar 90°</button>}
      {single?.type === "image" && <Crop key={single.id} shape={single} update={update}/>}
      {single?.type === "text" && <form key={single.id} onSubmit={event=>{
        event.preventDefault();
        const text = String(new FormData(event.currentTarget).get("text"));
        if (text.trim()) {
          update(single.id,s=>s.type==="text" ? {...s,text,marks:s.marks?.filter(m=>m.index<text.length)} : s);
          dialog.current?.close();
        }
      }}>
        <textarea aria-label="Editar texto" name="text" maxLength={MAX_TEXT_LENGTH} required defaultValue={single.text}/>
        <button>Aplicar texto</button>
      </form>}
    </fieldset>
  </dialog>;
}
