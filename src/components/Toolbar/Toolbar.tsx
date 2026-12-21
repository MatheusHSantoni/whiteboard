import { useLayoutEffect, useRef, useState } from "react";
import pencilIcon from "../../assets/pencil.svg";
import markerIcon from "../../assets/marker.svg";
import ColorPalette, { useRecentColors } from "./ColorPalette";
import {
  DEFAULT_DRAWING_COLOR, DEFAULT_FILL, DEFAULT_FONT_SIZE, FONTS, FONT_SIZES,
  IMAGE_TYPES, MAX_STROKE_WIDTH, type ElementStyle, type FreehandTool, type Shape, type Tool,
} from "../../types/shapes";

const tools = [
  { id: "select", label: "Selecionar", key: "V" },
  { id: "hand", label: "Mão", key: "H" },
  { id: "rectangle", label: "Retângulo", key: "S" },
  { id: "circle", label: "Círculo", key: "C" },
  { id: "arrow", label: "Seta", key: "A" },
  { id: "line", label: "Linha", key: "L" },
  { id: "pencil", label: "Lápis", key: "P" },
  { id: "marker", label: "Marca-texto", key: "M" },
  { id: "erase", label: "Borracha", key: "B" },
  { id: "text", label: "Texto", key: "T" },
] as const;

const toolIconPaths = {
  select: "m5 3 14 9-7 1.5L9 20 5 3Z",
  hand: "M7 13V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-12.5 4L2 12a1.7 1.7 0 0 1 2.7-2L7 13Z",
  rectangle: "M3 6h18v12H3z",
  circle: "M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z",
  arrow: "M4 19 20 5m-8 0h8v8",
  line: "M4 20 20 4",
  text: "M5 6V4h14v2M12 4v16m-4 0h8",
  erase: "m3.5 13.5 9.7-9.7a2 2 0 0 1 2.8 0l4.2 4.2a2 2 0 0 1 0 2.8L11 20H8l-4.5-3.7a2 2 0 0 1 0-2.8ZM8 9l8 8m-5 3h10",
};

function ImageIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="m3 17 5-5 4 4 3-3 6 6" />
      <circle cx="16" cy="9" r="1.5" />
    </svg>
  );
}

function ToolIcon({ tool }: { tool: Tool }) {
  if (tool === "pencil" || tool === "marker") {
    return <img className="tool-icon" src={tool === "pencil" ? pencilIcon : markerIcon} alt="" width={20} height={20} />;
  }

  return (
    <svg className="tool-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={toolIconPaths[tool]} />
    </svg>
  );
}

function clampDockPosition(position: number) {
  return Math.max(0, Math.min(100, position));
}

type ToolbarProps = {
  activeTool: Tool;
  strokeWidth?: number;
  onToolChange: (tool: Tool) => void;
  disabled: boolean;
  style?: ElementStyle;
  mixedColors?: boolean;
  styleType: Tool | Shape["type"];
  onImportImage: (file: File) => void;
  importing: boolean;
  onStyleChange: (patch: ElementStyle) => void;
  onStrokeWidthChange: (tool: FreehandTool | "erase", width: number) => void;
  onDelete?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
};

export default function Toolbar({
  activeTool, strokeWidth, onToolChange, disabled, style, mixedColors, styleType, onStyleChange, onStrokeWidthChange, onDelete, onUndo, onRedo, onImportImage, importing,
}: ToolbarProps) {
  const dockTrack = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{ x: number; position: number } | null>(null);
  const [dockPosition, setDockPosition] = useState(50);
  const imageInput = useRef<HTMLInputElement>(null);
  const extraTools = tools.filter(({ id }) => !["select", "hand", "pencil", "text"].includes(id));
  const activeExtra = extraTools.find(({ id }) => id === activeTool);

  const hasFill = styleType === "square" || styleType === "rectangle" || styleType === "circle";
  const { colors, remember } = useRecentColors();
  const color = style?.color ?? DEFAULT_DRAWING_COLOR;
  const fillColor = style?.fillColor ?? DEFAULT_FILL;
  function chooseColor(value: string, fill = false) {
    remember(value);
    onStyleChange(fill ? { fillColor: value, noFill: false } : { color: value });
  }

  useLayoutEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (disabled || event.defaultPrevented) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.isContentEditable || target?.closest("dialog, textarea, input:not([type=color]):not([type=file])")) return;

      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
        const key = event.key.toLowerCase();
        if (key === "b" && styleType === "text") {
          event.preventDefault();
          if (!event.repeat) onStyleChange({ bold: !style?.bold });
          return;
        }
        const action = key === "z" ? onUndo : key === "y" ? onRedo : undefined;
        if (action) {
          event.preventDefault();
          action();
          return;
        }
      }
      if (event.ctrlKey || event.metaKey || target?.closest("input, select")) return;

      if (strokeWidth !== undefined && (activeTool === "pencil" || activeTool === "marker" || activeTool === "erase") && !event.altKey &&
          (event.key === "+" || event.key === "-")) {
        event.preventDefault();
        const step = activeTool === "pencil" ? 1 : 2;
        onStrokeWidthChange(activeTool, strokeWidth + (event.key === "+" ? step : -step));
        return;
      }
      if (event.shiftKey || event.repeat) return;

      if (event.key === "Delete" && !event.altKey && onDelete) {
        event.preventDefault();
        onDelete();
        return;
      }
      if (!event.altKey) return;

      const tool = tools.find(({ key }) => key === event.key.toUpperCase());
      if (!tool) return;
      event.preventDefault();
      onToolChange(tool.id);
    }

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [activeTool, disabled, onToolChange, onDelete, onUndo, onRedo, onStrokeWidthChange, onStyleChange, strokeWidth, style?.bold, styleType]);

  return (
    <nav className="toolbar" aria-label="Ferramentas do quadro">
      <div className="tool-dock-track" ref={dockTrack}>
        <div
          className="tool-dock"
          ref={dock}
          data-align={dockPosition > 50 ? "right" : "left"}
          style={{ left: `${dockPosition}%`, translate: `${-dockPosition}%` }}
        >
          <div className="tool-dock-primary">
            <button
              type="button"
              className="icon-tool-button dock-grip"
              aria-label="Mover barra de ferramentas"
              aria-keyshortcuts="ArrowLeft ArrowRight"
              title="Arraste a barra pelos lados do cabeçalho"
              onPointerDown={(event) => {
                if (!event.isPrimary || event.button !== 0) return;
                dragStart.current = { x: event.clientX, position: dockPosition };
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                const start = dragStart.current;
                if (!start || !dockTrack.current || !dock.current ||
                    !event.currentTarget.hasPointerCapture(event.pointerId)) return;
                const travel = dockTrack.current.clientWidth - dock.current.offsetWidth;
                if (travel <= 0) return;
                setDockPosition(clampDockPosition(start.position + (event.clientX - start.x) * 100 / travel));
              }}
              onLostPointerCapture={() => { dragStart.current = null; }}
              onKeyDown={(event) => {
                if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                event.preventDefault();
                const step = event.key === "ArrowLeft" ? -10 : 10;
                setDockPosition((current) => clampDockPosition(current + step));
              }}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
                <circle cx="9" cy="6" r="1.2" /><circle cx="15" cy="6" r="1.2" />
                <circle cx="9" cy="12" r="1.2" /><circle cx="15" cy="12" r="1.2" />
                <circle cx="9" cy="18" r="1.2" /><circle cx="15" cy="18" r="1.2" />
              </svg>
            </button>
            <details className="shortcuts">
              <summary title="Atalhos">
                Atalhos
                <svg className="mobile-shortcuts-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2.5" y="5.5" width="19" height="13" rx="2" />
                  <path d="M6.5 9.5h.5m4.75 0h.5m4.75 0h.5m-11 4H7m10 0h.5m-7 1h3" />
                </svg>
              </summary>
              <dl className="shortcut-list">
                <div className="shortcut-category"><dt>Ferramentas</dt><dd /></div>
                {tools.map(({ id, label, key }) => (
                  <div key={id}>
                    <dt>
                      <button
                        type="button"
                        disabled={disabled}
                        aria-pressed={activeTool === id}
                        aria-keyshortcuts={`Alt+${key}`}
                        onClick={(event) => {
                          onToolChange(id);
                          const disclosure = event.currentTarget.closest("details");
                          if (disclosure) {
                            disclosure.open = false;
                            disclosure.querySelector("summary")?.focus();
                          }
                        }}
                      >
                        <ToolIcon tool={id} />
                        {label}
                      </button>
                    </dt>
                    <dd><kbd>Alt + {key}</kbd></dd>
                  </div>
                ))}
                <div className="shortcut-category shortcut-divider"><dt>Navegação e edição</dt><dd /></div>
                <div>
                  <dt>Mover o quadro</dt>
                  <dd><kbd>Ctrl + arrastar</kbd></dd>
                </div>
                <div>
                  <dt>Adicionar ou remover da seleção</dt>
                  <dd><kbd>Shift + clique</kbd></dd>
                </div>
                <div>
                  <dt>Ajustar espessura do lápis ou marca-texto</dt>
                  <dd><kbd>+ / −</kbd></dd>
                </div>
                <div>
                  <dt>Desfazer última edição</dt>
                  <dd><kbd>Ctrl + Z</kbd></dd>
                </div>
                <div>
                  <dt>Refazer edição desfeita</dt>
                  <dd><kbd>Ctrl + Y</kbd></dd>
                </div>
                <div>
                  <dt>Copiar seleção</dt>
                  <dd><kbd>Ctrl + C</kbd></dd>
                </div>
                <div>
                  <dt>Colar elementos</dt>
                  <dd><kbd>Ctrl + V</kbd></dd>
                </div>
                <div>
                  <dt>Apagar seleção</dt>
                  <dd><kbd>Delete</kbd></dd>
                </div>
                <div className="shortcut-category shortcut-divider"><dt>Edição de texto</dt><dd /></div>
                <div>
                  <dt>Confirmar texto</dt>
                  <dd><kbd>Enter</kbd></dd>
                </div>
                <div>
                  <dt>Lista numerada</dt>
                  <dd><kbd>Ctrl + Shift + 7</kbd></dd>
                </div>
                <div>
                  <dt>Lista com marcadores</dt>
                  <dd><kbd>Ctrl + Shift + 8</kbd></dd>
                </div>
                <div>
                  <dt>Lista de verificação</dt>
                  <dd><kbd>Ctrl + Shift + 9</kbd></dd>
                </div>
                <div>
                  <dt>Quebrar linha no texto</dt>
                  <dd><kbd>Shift + Enter</kbd></dd>
                </div>
                <div><dt>Alternar negrito</dt><dd><kbd>Ctrl + B</kbd></dd></div>
                <div>
                  <dt>Cancelar texto</dt>
                  <dd><kbd>Esc</kbd></dd>
                </div>
              </dl>
            </details>
            <div className="drawing-tools" role="group" aria-label="Ferramentas de desenho">
              {tools.filter(({ id }) => id !== "erase").map(({ id, label, key }) => (
                <button
                  key={id}
                  type="button"
                  disabled={disabled}
                  className={extraTools.some((tool) => tool.id === id) ? "icon-tool-button tool-secondary" : "icon-tool-button"}
                  aria-label={label}
                  data-tool={id}
                  title={`${label} (Alt + ${key})`}
                  aria-pressed={activeTool === id}
                  aria-keyshortcuts={`Alt+${key}`}
                  onClick={() => onToolChange(id)}
                >
                  <ToolIcon tool={id} />
                </button>
              ))}
              <button
                type="button"
                className="icon-tool-button tool-secondary"
                aria-label="Borracha"
                aria-keyshortcuts="Alt+B"
                title="Borracha (Alt + B)"
                aria-pressed={activeTool === "erase"}
                disabled={disabled}
                onClick={() => onToolChange(activeTool === "erase" ? "select" : "erase")}
              >
                <ToolIcon tool="erase" />
              </button>
              <label className="tool-color compact-style tool-secondary" title={importing ? "Abrindo imagem…" : "Inserir imagem"}>
                <ImageIcon />
                <input
                  ref={imageInput}
                  type="file"
                  accept={IMAGE_TYPES.join(",")}
                  disabled={disabled || importing}
                  aria-label="Inserir imagem"
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    if (file) onImportImage(file);
                  }}
                />
              </label>
            </div>
            <details className="more-tools">
              <summary aria-label={activeExtra ? `Mais ferramentas, ativa: ${activeExtra.label}` : "Mais ferramentas"} title={activeExtra?.label ?? "Mais ferramentas"}>
                {activeExtra ? <ToolIcon tool={activeExtra.id} /> : (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                    <rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" />
                    <rect x="4" y="14" width="6" height="6" rx="1" /><path d="M17 14v6m-3-3h6" />
                  </svg>
                )}
              </summary>
              <div className="more-tools-list" onClick={(event) => {
                if (!(event.target instanceof Element) || !event.target.closest("button")) return;
                const details = event.currentTarget.closest("details");
                if (details) {
                  details.open = false;
                  details.querySelector("summary")?.focus();
                }
              }}>
                {extraTools.map(({ id, label }) => (
                  <button type="button" key={id} disabled={disabled} aria-pressed={activeTool === id}
                    onClick={() => onToolChange(id === "erase" && activeTool === id ? "select" : id)}>
                    <ToolIcon tool={id} />{label}
                  </button>
                ))}
                <button type="button" disabled={disabled || importing} onClick={() => imageInput.current?.click()}>
                  <ImageIcon />Inserir imagem
                </button>
              </div>
            </details>
            <span className="active-tool-name" aria-hidden="true">
              {tools.find(({ id }) => id === activeTool)?.label}
            </span>
          </div>
        </div>
      </div>
      <div className="style-dock" role="group" aria-label="Estilo do elemento">
        {style && !disabled && (
          <details className="shortcuts palette-menu" key={styleType}>
            <summary aria-label="Cor da ferramenta" title={hasFill ? "Cor do contorno" : "Cor da ferramenta"}>
              <span className="fill-preview" style={{ backgroundColor: color }} />
            </summary>
            <label className="tool-color">
              Cor personalizada
              <input className="color-swatch" type="color" value={color}
                onChange={(event) => chooseColor(event.target.value)} />
            </label>
            <ColorPalette colors={colors} value={color} onPick={chooseColor} />
          </details>
        )}
        {mixedColors && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onStyleChange({ color: style?.color ?? DEFAULT_DRAWING_COLOR })}
          >Aplicar cor à seleção</button>
        )}
        <details className="shortcuts fill-menu" key={hasFill && !disabled ? "fill" : "fill-disabled"}>
          <summary
            aria-label="Preenchimento"
            title={style?.noFill ? "Sem preenchimento" : "Preenchimento"}
            aria-disabled={disabled || !hasFill}
            tabIndex={disabled || !hasFill ? -1 : undefined}
            onClick={(event) => {
              if (disabled || !hasFill) event.preventDefault();
            }}
          >
            <span className="fill-preview" data-empty={Boolean(style?.noFill)}
              style={{ backgroundColor: style?.noFill ? "transparent" : fillColor }} />
          </summary>
          <div className="shortcut-list">
            <label className="tool-color">
              Cor do preenchimento
              <input
                type="color"
                value={fillColor}
                disabled={disabled || !hasFill}
                onChange={(event) => chooseColor(event.target.value, true)}
              />
            </label>
            {hasFill && !disabled &&
              <ColorPalette colors={colors} value={fillColor} onPick={value => chooseColor(value, true)} />}
            <button
              type="button"
              disabled={disabled || !hasFill || !style?.noFill}
              onClick={() => onStyleChange({ fillColor: style?.fillColor ?? DEFAULT_FILL, noFill: false })}
            >Aplicar cor</button>
            <button
              type="button"
              disabled={disabled || !hasFill}
              aria-pressed={style?.noFill === true}
              onClick={() => onStyleChange({ noFill: true })}
            >Sem preenchimento</button>
          </div>
        </details>
        <label className="tool-color compact-style tool-font" style={{ fontFamily: FONTS[style?.font ?? "system"].stack }}>
          {FONTS[style?.font ?? "system"].label}
          <select
            aria-label="Fonte"
            value={style?.font ?? "system"}
            disabled={disabled || styleType !== "text"}
            onChange={(event) => {
              const font = event.target.value as keyof typeof FONTS;
              if (Object.hasOwn(FONTS, font)) onStyleChange({ font });
            }}
          >
            {Object.entries(FONTS).map(([id, { label }]) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          aria-label="Negrito"
          aria-pressed={style?.bold === true}
          aria-keyshortcuts="Control+B Meta+B"
          title="Negrito (Ctrl + B)"
          disabled={disabled || styleType !== "text"}
          onClick={() => onStyleChange({ bold: !style?.bold })}
        ><strong aria-hidden="true">B</strong></button>
        <label className="tool-color compact-style">
          {style?.fontSize ?? DEFAULT_FONT_SIZE} px
          <select
            aria-label="Tamanho"
            value={style?.fontSize ?? DEFAULT_FONT_SIZE}
            disabled={disabled || styleType !== "text"}
            onChange={(event) => onStyleChange({ fontSize: Number(event.target.value) })}
          >
            {style?.fontSize !== undefined && !FONT_SIZES.includes(style.fontSize) && (
              <option value={style.fontSize}>{style.fontSize} px</option>
            )}
            {FONT_SIZES.map((size) => <option key={size} value={size}>{size} px</option>)}
          </select>
        </label>
        {strokeWidth !== undefined && (activeTool === "marker" || activeTool === "pencil" || activeTool === "erase") && (
          <label className="stroke-width">
            <span aria-hidden="true" style={{ height: Math.min(14, strokeWidth), background: style?.color ?? DEFAULT_DRAWING_COLOR }} />
            {strokeWidth} px
            <input type="range" aria-label={activeTool === "erase" ? "Diâmetro da borracha" : "Espessura"}
              disabled={disabled} min={activeTool === "erase" ? 2 : 1} max={MAX_STROKE_WIDTH}
              value={strokeWidth} aria-valuetext={strokeWidth + " px"}
              onChange={(event) => onStrokeWidthChange(activeTool, event.currentTarget.valueAsNumber)} />
          </label>
        )}
      </div>
    </nav>
  );
}
