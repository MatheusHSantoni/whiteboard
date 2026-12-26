import type { BoardPattern } from "../utils/boardView";

type Props = {
  surface: number;
  onSurfaceChange: (value: number) => void;
  pattern: BoardPattern;
  onPatternChange: (value: BoardPattern) => void;
  penOnly: boolean;
  onPenOnlyChange: (value: boolean) => void;
};

export default function BoardAppearance({ surface, onSurfaceChange, pattern, onPatternChange, penOnly, onPenOnlyChange }: Props) {
  return (
    <div className="board-appearance">
      <label className="board-surface">
        <span className="surface-label">Fundo</span>
        <input type="range" min={0} max={100} step={1} value={surface}
          aria-label="Fundo da lousa" aria-valuetext={`${surface}%`}
          onChange={event => onSurfaceChange(event.currentTarget.valueAsNumber)} />
        <span aria-hidden="true">{surface}%</span>
      </label>
      <label className="board-grid-toggle">
        <input type="checkbox" checked={pattern === "grid"}
          onChange={event => onPatternChange(event.currentTarget.checked ? "grid" : "none")} />
        Mostrar grade
      </label>
      <label className="board-grid-toggle">
        <input type="checkbox" checked={pattern === "lines"}
          onChange={event => onPatternChange(event.currentTarget.checked ? "lines" : "none")} />
        Mostrar linhas
      </label>
      <label className="board-grid-toggle" title="Ignore a palma da mão ao escrever com uma caneta digital">
        <input type="checkbox" checked={penOnly} onChange={event => onPenOnlyChange(event.currentTarget.checked)} />
        Rejeitar toque da palma
      </label>
    </div>
  );
}
