import { useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { EditorGuide } from "./EditorGuide";
import pencilIcon from "../../assets/pencil.svg";
import markerIcon from "../../assets/marker.svg";
import "./canvasTools.css";
import ColorPalette, { useRecentColors } from "./ColorPalette";
import type { NotePatch, StickyNote } from "../../utils/stickyNotes";
import {
  DEFAULT_DRAWING_COLOR, DEFAULT_FILL, DEFAULT_FONT_SIZE, FONTS, FONT_SIZES,
  IMAGE_TYPES, MAX_STROKE_WIDTH, type ElementStyle, type FreehandTool, type NoteShape, type Shape, type Tool,
} from "../../types/shapes";

const tools = [
  { id: "select", label: "Selecionar", key: "V" },
  { id: "hand", label: "Mão", key: "H" },
  { id: "rectangle", label: "Retângulo", key: "S" },
  { id: "diamond", label: "Losango", key: "D" },
  { id: "circle", label: "Círculo", key: "C" },
  { id: "arrow", label: "Seta", key: "A" },
  { id: "line", label: "Linha", key: "L" },
  { id: "pencil", label: "Lápis", key: "P" },
  { id: "marker", label: "Marca-texto", key: "M" },
  { id: "erase", label: "Borracha", key: "B" },
  { id: "text", label: "Texto", key: "T" },
  { id: "sticky", label: "Nota adesiva", key: "N" },
] as const;

const toolIconPaths = {
  select: "m5 3 14 9-7 1.5L9 20 5 3Z",
  hand: "M7 13V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-12.5 4L2 12a1.7 1.7 0 0 1 2.7-2L7 13Z",
  rectangle: "M3 6h18v12H3z",
  diamond: "M12 2 22 12 12 22 2 12Z",
  circle: "M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z",
  arrow: "M4 19 20 5m-8 0h8v8",
  line: "M4 20 20 4",
  text: "M5 6V4h14v2M12 4v16m-4 0h8",
  sticky: "M3 3h18v11l-7 7H3zM14 21v-7h7M7 8h10M7 12h4",
  erase: "m3.5 13.5 9.7-9.7a2 2 0 0 1 2.8 0l4.2 4.2a2 2 0 0 1 0 2.8L11 20H8l-4.5-3.7a2 2 0 0 1 0-2.8ZM8 9l8 8m-5 3h10",
};

function normalizeSearch(value: string) {
  return value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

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

const NOTE_FORMATS: readonly [NoteShape, string, string][] = [
  ["rect", "Retângulo", "M4 5h16v14H4z"],
  ["rounded", "Arredondado", "M9 5h6a5 5 0 0 1 5 5v4a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-4a5 5 0 0 1 5-5z"],
  ["oval", "Oval", "M12 5c4.4 0 8 3.1 8 7s-3.6 7-8 7-8-3.1-8-7 3.6-7 8-7z"],
  ["bubble", "Balão", "M6 4h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-4 4v-4H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"],
];

type ToolbarProps = {
  guide: RefObject<HTMLDialogElement | null>;
  note?: StickyNote;
  onNoteChange: (patch: NotePatch) => void;
  onDuplicate: () => void;
  eraseWhole: boolean;
  onEraseWhole: (value: boolean) => void;
  recognizeShapes: boolean;
  onRecognizeShapes: (value: boolean) => void;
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
  guide, note, onNoteChange, onDuplicate,
  eraseWhole, onEraseWhole, recognizeShapes, onRecognizeShapes,
  activeTool, strokeWidth, onToolChange, disabled, style, mixedColors, styleType, onStyleChange, onStrokeWidthChange, onDelete, onUndo, onRedo, onImportImage, importing,
}: ToolbarProps) {
  const palette = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [expandedNote, setExpandedNote] = useState<string>();
  const search = normalizeSearch(query);
  const matches = tools.filter(tool => normalizeSearch(tool.label).includes(search));
  function openPalette() {
    setQuery("");
    palette.current?.showModal();
    palette.current?.querySelector("input")?.focus();
  }
  const imageInput = useRef<HTMLInputElement>(null);
  const [hidden, setHidden] = useState<Tool[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("whiteboard:hidden-tools") ?? "[]");
      return Array.isArray(saved) ? saved.filter(id => id !== "select" && tools.some(t => t.id === id)) : [];
    } catch { return []; }
  });
  function customize(ids: Tool[]) {
    setHidden(ids);
    try { localStorage.setItem("whiteboard:hidden-tools", JSON.stringify(ids)); } catch { /* Preferência só em memória. */ }
  }
  const extraTools = tools.filter(({ id }) => !["select", "hand", "pencil", "text"].includes(id));
  const activeExtra = extraTools.find(({ id }) => id === activeTool);

  const hasFill = styleType === "square" || styleType === "rectangle" || styleType === "diamond" || styleType === "circle";
  const { colors, remember, favorites, toggleFavorite } = useRecentColors();
  const color = style?.color ?? DEFAULT_DRAWING_COLOR;
  const fillColor = style?.fillColor ?? DEFAULT_FILL;
  function chooseColor(value: string, fill = false) {
    remember(value);
    onStyleChange(fill ? { fillColor: value, noFill: false } : { color: value });
  }

  const handleShortcut = useEffectEvent((event: KeyboardEvent) => {
      if (disabled || event.defaultPrevented) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.isContentEditable || target?.closest("dialog, textarea, input:not([type=color]):not([type=file])")) return;

      if ((event.ctrlKey || event.metaKey) && !event.altKey) {
        const key = event.key.toLowerCase();
        if (event.shiftKey && key !== "z") return;
        if (key === "b" && styleType === "text") {
          event.preventDefault();
          if (!event.repeat) onStyleChange({ bold: !style?.bold });
          return;
        }
        const action = key === "z" && !event.shiftKey ? onUndo : key === "y" || key === "z" ? onRedo : undefined;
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
      if (event.key === "/" && !event.altKey && !event.repeat && !event.isComposing) {
        event.preventDefault();
        openPalette();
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
  });

  useLayoutEffect(() => {
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  return (
    <nav className="toolbar" aria-label="Ferramentas do quadro">
      <EditorGuide dialog={guide} tools={tools} hidden={hidden} customize={customize} />
      <dialog ref={palette} className="tool-search" aria-label="Buscar ferramenta">
        <input aria-label="Buscar ferramenta" placeholder="Buscar ferramenta…" value={query}
          onChange={event => setQuery(event.target.value)} onKeyDown={event => {
            if (event.key === "Enter" && matches[0]) { onToolChange(matches[0].id); palette.current?.close(); }
          }} />
        {matches.map(tool => <button key={tool.id} onClick={() => { onToolChange(tool.id); palette.current?.close(); }}>
          <ToolIcon tool={tool.id} />{tool.label}<kbd>Alt + {tool.key}</kbd>
        </button>)}
        {!matches.length && <p>Nenhuma ferramenta encontrada.</p>}
        <form method="dialog"><button>Fechar</button></form>
      </dialog>
      <div className="tool-dock-track">
        <div className="tool-dock">
          <div className="tool-dock-primary">
            <button className="search-trigger" disabled={disabled} onClick={openPalette} title="Buscar ferramenta (/)" aria-label="Buscar ferramenta">
              <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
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
                <div className="shortcut-category"><dt>Ferramentas</dt><dd /></div><div><dt>Buscar ferramenta</dt><dd>/</dd></div><div><dt>Modo foco</dt><dd>F</dd></div>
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
              {tools.filter(({ id }) => id !== "erase" && (!hidden.includes(id) || id === activeTool)).map(({ id, label, key }) => (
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
              {(!hidden.includes("erase") || activeTool === "erase") && <button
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
              </button>}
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
          </div>
        </div>
      </div>
      <div className="style-dock" role="group" aria-label="Estilo do elemento">
        {note && !disabled && <button type="button" className="note-options-toggle"
          aria-expanded={expandedNote === note.paper.id} aria-controls="note-settings"
          onClick={() => setExpandedNote(expandedNote === note.paper.id ? undefined : note.paper.id)}>
          Opções da nota
        </button>}
        {note && !disabled && <fieldset id="note-settings" className="note-settings" disabled={note.paper.locked || note.label.locked}>
          <legend>Nota adesiva</legend>
          <div className="paper-swatches">
            {Object.entries({ Amarelo: "#ffeb95", Verde: "#baf2d8", Azul: "#badcff", Rosa: "#ffc7da", Lilás: "#ded0ff" })
              .map(([name, color]) => <button type="button" key={color} aria-label={"Papel " + name}
                aria-pressed={note.paper.fillColor === color} title={name} onClick={() => onNoteChange({ fillColor: color })}>
                <span style={{ background: color }} />
              </button>)}
          </div>
          <div className="paper-shapes" role="group" aria-label="Formato da nota">
            {NOTE_FORMATS.map(([shape, name, path]) => <button type="button" key={shape} title={name}
              aria-label={"Formato " + name} aria-pressed={(note.paper.noteShape ?? "rect") === shape}
              onClick={() => onNoteChange({ noteShape: shape })}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
                strokeLinejoin="round"><path d={path} /></svg>
            </button>)}
          </div>
          {(["width", "height"] as const).map(side => {
            const value = Math.round(note.paper[side]);
            return <label className="draw-setting" key={side}>{side === "width" ? "Largura" : "Altura"}
              <input aria-label={(side === "width" ? "Largura" : "Altura") + " da nota"} type="number"
                key={note.paper.id + ":" + value} defaultValue={value} min={side === "width" ? 100 : 96} max={2048} step={1}
                onKeyDown={event => {
                  if (event.key === "Enter") event.currentTarget.blur();
                  if (event.key === "Escape") event.currentTarget.value = String(value);
                }}
                onBlur={event => {
                  const size = event.target.valueAsNumber;
                  if (event.target.validity.valid && Number.isFinite(size) && size !== value) onNoteChange({ [side]: size });
                  else event.target.value = String(value);
                }}/> px
            </label>;
          })}
          <button type="button" onClick={() => onNoteChange({ checklist: true })}
            aria-pressed={/^[☐☑]( |$)/m.test(note.label.text)}>Lista de tarefas</button>
          <button type="button" onClick={onDuplicate}>Duplicar nota</button>
        </fieldset>}
        {activeTool === "erase" && <label className="draw-setting">
          <input type="checkbox" checked={eraseWhole} onChange={event => onEraseWhole(event.target.checked)} />
          Apagar traço inteiro
        </label>}
        {activeTool === "pencil" && <label className="draw-setting">
          <input type="checkbox" checked={recognizeShapes} onChange={event => onRecognizeShapes(event.target.checked)} />
          Reconhecer formas
        </label>}
        {(styleType === "line" || styleType === "arrow") && <>
          <button type="button" aria-pressed={!!style?.dashed} disabled={disabled}
            onClick={() => onStyleChange({ dashed: !style?.dashed })}>Tracejado</button>
          {styleType === "arrow" && <label className="draw-setting">Ponta
            <select aria-label="Ponta da seta" disabled={disabled} value={style?.arrowStyle ?? "end"}
              onChange={event => onStyleChange({ arrowStyle: event.target.value as ElementStyle["arrowStyle"] })}>
              <option value="end">Simples</option><option value="both">Dupla</option><option value="open">Aberta</option>
            </select>
          </label>}
        </>}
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
            <ColorPalette colors={colors} favorites={favorites} toggleFavorite={toggleFavorite} value={color} onPick={chooseColor} />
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
              <ColorPalette colors={colors} favorites={favorites} toggleFavorite={toggleFavorite} value={fillColor} onPick={value => chooseColor(value, true)} />}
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
