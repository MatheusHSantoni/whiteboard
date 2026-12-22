import { useLayoutEffect, useRef } from "react";
import type { Point } from "../types/shapes";
import type { Arrangement } from "../utils/selection";
import "./SelectionMenu.css";

export type SelectionAction = Arrangement | "selectAll" | "duplicate" | "group" | "ungroup" | "delete";

export function SelectionMenu({ point, count, units, grouped, run, close }: {
  point: Point; count: number; units: number; grouped: boolean;
  run: (action: SelectionAction) => void; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.style.left = Math.max(8, Math.min(point.x, innerWidth - el.offsetWidth - 8)) + "px";
    el.style.top = Math.max(8, Math.min(point.y, innerHeight - el.offsetHeight - 8)) + "px";
  }, [point]);

  const item = (action: SelectionAction, label: string, key?: string) => (
    <button type="button" onClick={() => {
      dialog.current?.close();
      run(action);
    }}>{label}{key && <kbd>{key}</kbd>}</button>
  );
  return (
    <dialog ref={dialog} className="selection-menu" aria-label="Organizar elementos"
      onClose={close} onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}>
      {item("selectAll", "Selecionar tudo", "Ctrl+A")}
      {count > 0 && <>
        {item("duplicate", "Duplicar", "Ctrl+D")}
        {units > 1 && item("group", "Agrupar", "Ctrl+G")}
        {grouped && item("ungroup", "Desagrupar", "Ctrl+Shift+G")}
        <hr />
        {item("front", "Trazer para frente")}
        {item("back", "Enviar para trás")}
        {units > 1 && <>
          <hr />
          {item("left", "Alinhar à esquerda")}
          {item("right", "Alinhar à direita")}
          {item("top", "Alinhar pelo topo")}
          {item("bottom", "Alinhar pela base")}
        </>}
        <hr />
        {item("delete", "Apagar seleção", "Delete")}
      </>}
      <form method="dialog"><button>Fechar</button></form>
    </dialog>
  );
}
