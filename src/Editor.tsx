import "./App.css";
import "./studio.css";
import { arrange, selectionUnits } from "./utils/selection";
import { SelectionMenu, type SelectionAction } from "./components/SelectionMenu";
import Objects, { objectName } from "./components/Objects";
import SaveTime from "./components/Toolbar/SaveTime";
import ClassTools from "./components/ClassTools";
import type { NoteFrame } from "./components/Shapes/BoardShape";
import { includeNoteParts, layoutNote, type NotePatch, NOTE_PROMPT, regroup, stickyNotes } from "./utils/stickyNotes";
import { transformTarget, duplicateShapes, expandSelection } from "./utils/connectors";
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { Layer } from "konva/lib/Layer";
import { useBoardTab } from "./hooks/useBoardTab";
import { downloadBoardPng } from "./utils/boardPng";
import { isConnector, moveConnectedShapes, setConnectorPoints, updateShapeTargets, type ConnectorEndpoint } from "./utils/connectors";
import { downloadBackup, type BoardStorage } from "./utils/boardLibrary";
import Whiteboard from "./components/Canvas/Whiteboard";
import Toolbar from "./components/Toolbar/Toolbar";
import { readBoardImage } from "./utils/boardImage";
import { eraseStroke } from "./utils/eraseStroke";
import { useWhiteboard } from "./hooks/useWhiteboard";
import { MAX_BACKUP_BYTES } from "./types/shapes";
import { formatList } from "./components/Canvas/textLists";
import type { Alignment } from "./components/Canvas/alignment";
import { DEFAULT_DRAWING_COLOR, isImportableBoard, isShapeList, MAX_STROKE_WIDTH, resizeShape, type FreehandTool, type ElementStyle, type Point, type Shape, type TextGeometry, type TextMark, type Tool } from "./types/shapes";

const BOARD_CLIPBOARD_TYPE = "application/x-whiteboard-shapes+json";
const PASTE_OFFSET = 20;

const BOARD_SURFACES = [[255, 255, 255], [248, 250, 252], [18, 18, 18]] as const;

/**
 * As setas movem a seleção só com o foco no quadro ou fora de controles; em botões,
 * links e menus elas continuam servindo para a navegação por teclado.
 */
function canMoveWithArrows(target: EventTarget | null) {
  if (!(target instanceof HTMLElement) || target === document.body) return true;
  if (target.isContentEditable || target.closest("input, select, textarea, dialog")) return false;
  if (target.classList.contains("board-area") || target.closest(".quadro")) return true;
  return !target.closest("button, a, summary, [tabindex]");
}

function closeBoardActions(button: HTMLButtonElement) {
  const menu = button.closest("details");
  if (!menu) return;
  menu.open = false;
  menu.querySelector("summary")?.focus();
}

function getBoardSurface(percent: number) {
  const [start, end] = percent <= 50 ? BOARD_SURFACES.slice(0, 2) : BOARD_SURFACES.slice(1);
  const progress = (percent <= 50 ? percent : percent - 50) / 50;
  const [r, g, b] = start.map((value, index) => Math.round(value + (end[index] - value) * progress));
  const [red, green, blue] = [r, g, b].map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return {
    color: `rgb(${r}, ${g}, ${b})`,
    dark: 0.2126 * red + 0.7152 * green + 0.0722 * blue <= 0.18,
  };
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 500;
const ZOOM_STEP = 25;
/** Um clique da roda do mouse (deltaY ≈ 100) equivale a um passo de 25%. */
const WHEEL_ZOOM_BASE = 1.25;

type BoardView = { zoom: number; offset: Point };

function round(value: number) {
  return Math.round(value * 100) / 100 + 0;
}

function clampZoom(zoom: number) {
  return round(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom)));
}

function initialView(key: string) {
  const defaults = { zoom: 100, surface: 50, grid: true, offset: { x: 0, y: 0 } };
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null");
    if (Number.isFinite(value?.zoom) && value.zoom >= MIN_ZOOM && value.zoom <= MAX_ZOOM) defaults.zoom = value.zoom;
    if (Number.isInteger(value?.surface) && value.surface >= 0 && value.surface <= 100) defaults.surface = value.surface;
    if (typeof value?.grid === "boolean") defaults.grid = value.grid;
    if (Number.isFinite(value?.offset?.x) && Number.isFinite(value?.offset?.y)) defaults.offset = { x: value.offset.x, y: value.offset.y };
  } catch { /* As preferências são opcionais. */ }
  return defaults;
}

/** Avança para o próximo múltiplo de 25%, mesmo partindo de um zoom livre (roda ou pinça). */
function stepZoom(zoom: number, direction: 1 | -1) {
  const next = direction > 0 ? Math.floor(zoom / ZOOM_STEP + 1e-9) * ZOOM_STEP + ZOOM_STEP
    : Math.ceil(zoom / ZOOM_STEP - 1e-9) * ZOOM_STEP - ZOOM_STEP;
  return clampZoom(next);
}

function zoomView(view: BoardView, zoom: number, anchor: Point): BoardView {
  const next = clampZoom(zoom);
  if (next === view.zoom) return view;
  const ratio = next / view.zoom;
  return {
    zoom: next,
    offset: {
      x: round(anchor.x - (anchor.x - view.offset.x) * ratio),
      y: round(anchor.y - (anchor.y - view.offset.y) * ratio),
    },
  };
}

const instructions: Record<Tool, string> = {
  select: "",
  diamond: "Clique e arraste para desenhar um losango.",
  sticky: "Clique para inserir uma nota ou editar uma existente. Enter confirma e Esc cancela.",
  hand: "Arraste para mover o quadro.",
  pencil: "Arraste para desenhar livremente.",
  marker: "Arraste para destacar uma área da lousa.",
  erase: "Arraste para apagar partes dos traços. Use Delete para apagar um traço selecionado.",
  rectangle: "Clique e arraste para desenhar um retângulo.",
  circle: "Arraste de um canto ao outro para desenhar um círculo.",
  line: "Clique e arraste para desenhar uma linha.",
  arrow: "Clique e arraste do início até a ponta da seta.",
  text: "Clique no quadro e digite. Enter confirma e Esc cancela.",
};

export function Editor({ boardId, boardName, storage, server, deleting, deleteDisabled, deleteError, onDeleteBoard, navigation }: {
  boardId: string;
  boardName: string;
  deleteDisabled: boolean;
  deleteError: string;
  onDeleteBoard: () => void;
  storage: BoardStorage;
  server: boolean;
  deleting: boolean;
  navigation?: (locked: boolean) => ReactNode;
}) {
  const [tool, setTool] = useState<Tool>("select");
  const [eraseWhole, setEraseWhole] = useState(false);
  const [recognizeShapes, setRecognizeShapes] = useState(false);
  const [penOnly, setPenOnly] = useState(false);
  const [styles, setStyles] = useState<Record<Exclude<Tool, "select" | "erase" | "hand">, ElementStyle>>({
    diamond: { noFill: true },
    sticky: {},
    rectangle: { noFill: true }, circle: { noFill: true }, arrow: {}, line: {}, text: { font: "system" },
    pencil: {}, marker: { color: "#fff176" },
  });
  const [strokeWidths, setStrokeWidths] = useState({ pencil: 3, marker: 18, erase: 16 });
  const [selection, setSelectedIds] = useState<string[]>([]);
  const viewKey = `whiteboard:view:${server ? "server" : "local"}:${boardId}`;
  const [view] = useState(() => initialView(viewKey + ":settings"));
  const [surfacePercent, setSurfacePercent] = useState(view.surface);
  const [focusMode, setFocusMode] = useState(false);
  const surface = getBoardSurface(surfacePercent);
  useEffect(() => {
    function focusShortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
          event.isComposing || document.querySelector("dialog[open]") ||
          (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest("input,select,textarea")))) return;
      if (event.key.toLowerCase() === "f") {
        event.preventDefault();
        setFocusMode(value => !value);
      } else if (event.key === "Escape") setFocusMode(false);
    }
    window.addEventListener("keydown", focusShortcut);
    return () => window.removeEventListener("keydown", focusShortcut);
  }, []);
  const [showGrid, setShowGrid] = useState(view.grid);
  const [{ zoom, offset }, setView] = useState<BoardView>(() => ({ zoom: view.zoom, offset: view.offset }));
  const [alignment, setAlignment] = useState<Alignment>("free");
  const [menu, setMenu] = useState<Point>();
  const editor = useRef<HTMLElement>(null);
  const boardArea = useRef<HTMLDivElement>(null);
  const drawingLayer = useRef<Layer>(null);
  const objects = useRef<HTMLDialogElement>(null);
  const [showObjects, setShowObjects] = useState(false);
  const exportDialog = useRef<HTMLDialogElement>(null);
  const [exportingPng, setExportingPng] = useState(false);
  const [exportError, setExportError] = useState("");
  const [imageError, setImageError] = useState("");
  const [importing, setImporting] = useState(false);
  const pdfInput = useRef<HTMLInputElement>(null);
  const guide = useRef<HTMLDialogElement>(null);
  const pdfDialog = useRef<HTMLDialogElement>(null);
  const pdfTask = useRef<AbortController | null>(null);
  const [pdfStatus, setPdfStatus] = useState("");
  useEffect(() => () => pdfTask.current?.abort(), []);
  const board = useWhiteboard(storage);
  const [draftActive, setDraftActive] = useState(false);
  const { replaced, replacedAnother, blocked } = useBoardTab(`${server ? "server" : "local"}:${boardId}`, board.dirty || draftActive || importing);
  const tabNotice = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (replaced || replacedAnother) tabNotice.current?.showModal();
  }, [replaced, replacedAnother]);
  useEffect(() => {
    const area = boardArea.current;
    if (!area) return;

    function handleWheel(event: WheelEvent) {
      if (!event.deltaY || !(event.target instanceof Element)) return;
      const canvas = event.target.closest(".quadro");
      if (!canvas || event.target.closest(".inline-text-editor, textarea, input, select")) return;
      event.preventDefault();
      // Proporcional ao deslocamento: um clique da roda dá 25%, e os eventos pequenos
      // e frequentes do trackpad produzem um zoom suave em vez de saltos.
      const pixels = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 33 : event.deltaY;
      const factor = WHEEL_ZOOM_BASE ** (-Math.max(-100, Math.min(100, pixels)) / 100);
      const bounds = canvas.getBoundingClientRect();
      const anchor = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
      setView(view => zoomView(view, view.zoom * factor, anchor));
    }

    // O listener precisa ser não passivo para impedir o zoom do navegador.
    area.addEventListener("wheel", handleWheel, { passive: false });
    return () => area.removeEventListener("wheel", handleWheel);
  }, []);

  useEffect(() => {
    if (!board.dirty) return;
    function confirmExit(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", confirmExit);
    return () => window.removeEventListener("beforeunload", confirmExit);
  }, [board.dirty]);
  const selectedIds = useMemo(() => {
    if (!selection.length) return selection;
    const existing = new Set(board.shapes.map(({ id }) => id));
    return expandSelection(board.shapes, selection.filter((id) => existing.has(id)));
  }, [board.shapes, selection]);
  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selected = tool === "select" && selectedIds.length === 1
    ? board.shapes.find(({ id }) => id === selectedIds[0]) : undefined;
  const groupStyle = tool === "select" && selectedIds.length > 1
    ? board.shapes.find((shape) => shape.type !== "image" && selectedIdSet.has(shape.id))
    : undefined;
  const mixedColors = groupStyle && board.shapes.some((shape) =>
    shape.type !== "image" && selectedIdSet.has(shape.id) &&
    (shape.color ?? DEFAULT_DRAWING_COLOR) !== (groupStyle.color ?? DEFAULT_DRAWING_COLOR),
  );
  const drawingStyle = tool === "select" || tool === "erase" || tool === "hand" ? undefined : styles[tool];

  const strokeWidth = tool === "pencil" || tool === "marker" || tool === "erase" ? strokeWidths[tool] : undefined;

  function changeStrokeWidth(tool: FreehandTool | "erase", width: number) {
    setStrokeWidths((current) => ({
      ...current,
      [tool]: Math.max(tool === "erase" ? 2 : 1, Math.min(MAX_STROKE_WIDTH, width)),
    }));
  }

  function changeStyle(patch: ElementStyle) {
    if (note) {
      changeNote(patch);
    } else if (tool !== "select" && tool !== "erase" && tool !== "hand") {
      setStyles((previous) => ({ ...previous, [tool]: { ...previous[tool], ...patch } }));
    } else if (selected) {
      updateShape(selected.id, (shape) => ({ ...shape, ...patch }));
    } else if (groupStyle && patch.color !== undefined) {
      const { color } = patch;
      board.setShapes((shapes) => shapes.map((shape) =>
        !shape.locked && shape.type !== "image" && selectedIdSet.has(shape.id) && shape.color !== color
          ? { ...shape, color }
          : shape,
      ));
    }
  }
  const canExport = !board.loading && !board.loadFailed && !deleting;
  const disabled = replaced || !canExport;

  useEffect(() => {
    // Uma aba substituída não deve sobrescrever a visualização da aba ativa.
    if (disabled) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(viewKey + ":settings", JSON.stringify({ surface: surfacePercent, grid: showGrid, zoom, offset }));
      } catch { /* O desenho continua disponível sem preferências. */ }
    }, 300);
    return () => clearTimeout(timer);
  }, [viewKey, surfacePercent, showGrid, zoom, offset, disabled]);

  function canvasCenter(): Point {
    const bounds = boardArea.current?.querySelector(".quadro")?.getBoundingClientRect();
    return { x: (bounds?.width ?? 0) / 2, y: (bounds?.height ?? 0) / 2 };
  }

  /** Aplica o zoom mantendo fixo o ponto da tela indicado (por padrão, o centro do quadro). */
  function zoomTo(zoom: number | ((current: number) => number), anchor = canvasCenter()) {
    setView(view => zoomView(view, typeof zoom === "number" ? zoom : zoom(view.zoom), anchor));
  }

  function changeView(position: Point, scale?: number) {
    setView(view => ({
      zoom: scale === undefined ? view.zoom : clampZoom(scale * 100),
      offset: { x: round(position.x), y: round(position.y) },
    }));
  }
  const chosen = useMemo(() => board.shapes.filter(({ id }) => selectedIdSet.has(id)), [board.shapes, selectedIdSet]);
  const units = useMemo(() => selectionUnits(chosen), [chosen]);
  const note = tool === "select" && chosen.length === 2 ? stickyNotes(chosen).get(chosen[0].id) : undefined;
  const grouped = !note && chosen.some((shape) => shape.groupId);

  function changeNote(patch: NotePatch) {
    if (!note || disabled || note.paper.locked || note.label.locked) return;
    const { noteShape, fillColor, checklist, ...style } = patch;
    const list = checklist && (note.placeholder
      ? { text: note.label.text === "☐" ? NOTE_PROMPT : "☐", marks: [] }
      : formatList("Digit9", note.label.text, note.label.marks ?? [], 0, note.label.text.length));
    if (checklist && !list) {
      setImageError("A lista excederia o limite de 500 caracteres. Reduza o texto da nota.");
      return;
    }
    const { paper, label } = layoutNote({
      ...note.paper,
      ...(noteShape && { noteShape: noteShape === "rect" ? undefined : noteShape }),
      ...(fillColor && { fillColor, color: fillColor, noFill: false }),
    }, {
      ...note.label, ...style,
      ...(list && { text: list.text, marks: list.marks }),
    });
    if (note.placeholder) paper.sticky = "placeholder";
    board.setShapes(current => transformTarget(
      transformTarget(current, label.id, () => label), paper.id, () => paper,
    ));
  }

  // As alças da nota mudam o papel; o texto acompanha o deslocamento e se reorganiza na nova largura.
  function resizeNote(id: string, frame: NoteFrame) {
    if (disabled) return;
    const target = stickyNotes(board.shapes).get(id);
    if (!target || target.paper.locked || target.label.locked) return;
    const dx = frame.x - target.paper.x, dy = frame.y - target.paper.y;
    const { paper, label } = layoutNote(
      { ...target.paper, x: frame.x, y: frame.y, width: frame.width, minHeight: frame.height },
      { ...target.label, x: target.label.x + dx, y: target.label.y + dy },
    );
    if (target.placeholder) paper.sticky = "placeholder";
    board.setShapes(current => transformTarget(
      transformTarget(current, label.id, () => label), paper.id, () => paper,
    ));
  }

  function selectionAction(action: SelectionAction) {
    if (disabled) return;
    setTool("select");
    if (action === "selectAll") {
      setSelectedIds(board.shapes.map(({ id }) => id));
    } else if (!chosen.length) return;
    else if (action === "duplicate") {
      duplicate();
    } else if (action === "group" || action === "ungroup") {
      if (chosen.some((shape) => shape.locked)) return;
      if (action === "group" ? units.length < 2 : !grouped) return;
      const groupId = action === "group" ? crypto.randomUUID() : undefined;
      board.setShapes((current) => regroup(current, selectedIdSet, groupId));
    } else if (action === "delete") eraseShapes(selectedIds);
    else {
      if (chosen.some((shape) => shape.locked)) return;
      const arranged = arrange(board.shapes, selectedIdSet, action, drawingLayer.current);
      board.setShapes(arranged);
    }
  }

  useEffect(() => {
    function handleSelection(event: KeyboardEvent) {
      if (disabled || event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey)) return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable ||
          event.target.closest("dialog, input, select, textarea"))) return;
      const key = event.key.toLowerCase();
      if (event.shiftKey && key !== "g") return;
      if (key !== "a" && (tool !== "select" || !chosen.length || (key !== "d" && key !== "g"))) return;
      event.preventDefault();
      if (!event.repeat) selectionAction(key === "a" ? "selectAll" : key === "d" ? "duplicate" : event.shiftKey ? "ungroup" : "group");
    }
    window.addEventListener("keydown", handleSelection);
    return () => window.removeEventListener("keydown", handleSelection);
  });

  function withFullLayer<T>(action: () => T): T {
    flushSync(() => setExportingPng(true));
    try {
      return action();
    } finally {
      flushSync(() => setExportingPng(false));
    }
  }

  async function exportPng() {
    const layer = drawingLayer.current;
    if (!layer) return;
    setExportError("");
    // A captura usa os elementos sem alças nem decoração de seleção.
    try {
      await withFullLayer(() => downloadBoardPng(layer, surface.color));
    } catch {
      setExportError("Não foi possível exportar o quadro em PNG.");
    }
  }
  const previousPaste = useRef<{ payload: string; offset: number } | null>(null);

  function canUseClipboard(event: ClipboardEvent): boolean {
    const target = event.target;
    return !event.defaultPrevented && !(target instanceof HTMLElement &&
      (target.isContentEditable || target.closest("dialog, input, textarea, select")));
  }

  const copySelection = useEffectEvent((event: ClipboardEvent) => {
    if (!canUseClipboard(event) || tool !== "select" || !selectedIds.length ||
        !event.clipboardData || window.getSelection()?.isCollapsed === false) return;
    event.clipboardData.setData(BOARD_CLIPBOARD_TYPE, JSON.stringify(
      board.shapes.filter((shape) => selectedIdSet.has(shape.id)),
    ));
    previousPaste.current = null;
    event.preventDefault();
  });

  const pasteShapes = useEffectEvent((event: ClipboardEvent) => {
    if (!canUseClipboard(event)) return;
    const payload = event.clipboardData?.getData(BOARD_CLIPBOARD_TYPE);
    if (!payload) return;

    let data: unknown;
    try {
      data = JSON.parse(payload);
    } catch {
      return;
    }
    if (!isShapeList(data) || !data.length) return;
    const last = previousPaste.current;
    const offset = last?.payload === payload ? last.offset + PASTE_OFFSET : PASTE_OFFSET;
    previousPaste.current = { payload, offset };
    const copies = duplicateShapes(data, offset);
    if (!isImportableBoard(copies)) return;
    event.preventDefault();
    board.setShapes((shapes) => [...shapes, ...copies]);
    setSelectedIds(copies.map(({ id }) => id));
    setTool("select");
  });

  useEffect(() => {
    if (disabled) return;
    window.addEventListener("copy", copySelection);
    window.addEventListener("paste", pasteShapes);
    return () => {
      window.removeEventListener("copy", copySelection);
      window.removeEventListener("paste", pasteShapes);
    };
  }, [disabled]);

  async function importPdf(file: File) {
    const layer = drawingLayer.current;
    if (disabled || !layer || importing) return;
    const task = new AbortController();
    pdfTask.current = task;
    setImporting(true);
    setImageError("");
    setPdfStatus("Abrindo PDF…");
    pdfDialog.current?.showModal();
    try {
      const { readPdf } = await import("./utils/importPdf");
      const center = layer.getAbsoluteTransform().copy().invert().point({ x: layer.width()/2, y: layer.height()/2 });
      const available = MAX_BACKUP_BYTES - new Blob([JSON.stringify({ version: 1, shapes: board.shapes })]).size;
      const { pictures, pages } = await readPdf(file, center, available, task.signal,
        (index, count) => setPdfStatus(`Preparando página ${index} de ${count}…`));
      if (task.signal.aborted) return;
      if (!isImportableBoard([...pictures, ...board.shapes])) throw new Error("O quadro excederia os limites de restauração.");
      board.setShapes(current => [...pictures, ...current]);
      setTool("select");
      setSelectedIds([]);
      window.dispatchEvent(new CustomEvent("whiteboard-pdf-pages", { detail: { boardId, pages } }));
    } catch (error) {
      if (!task.signal.aborted) setImageError(error instanceof Error && error.name === "Error"
        ? error.message : "Não foi possível abrir o PDF. Verifique se é válido e está sem senha.");
    } finally {
      pdfDialog.current?.close();
      pdfTask.current = null;
      setImporting(false);
    }
  }

  async function importImage(file: File) {
    setImageError("");
    setImporting(true);
    try {
      const image = await readBoardImage(file);
      const layer = drawingLayer.current;
      const stage = layer?.getStage();
      if (!stage || !layer) return;
      const center = layer.getAbsoluteTransform().copy().invert().point({
        x: stage.width()/2, y: stage.height()/2,
      });
      addShape({ ...image, x: center.x - image.width/2, y: center.y - image.height/2 });
      setSelectedIds([image.id]);
      setTool("select");
    } catch (error) {
      setImageError(error instanceof Error ? error.message : "Não foi possível abrir a imagem.");
    } finally {
      setImporting(false);
    }
  }

  function updateShape(id: string, update: (shape: Shape) => Shape) {
    board.setShapes(shapes => transformTarget(shapes, id, update));
  }

  function changeImageSize(id: string, width: number, height: number) {
    updateShape(id, (shape) => shape.type === "image" ? { ...shape, width, height } : shape);
  }

  function changeShapeSize(id: string, point: Point) {
    updateShape(id, (shape) => resizeShape(shape, point));
  }

  function changeTextSize(id: string, geometry: TextGeometry) {
    updateShape(id, (shape) => shape.type === "text" ? { ...shape, ...geometry } : shape);
  }

  function editText(id: string, text: string, marks: TextMark[], bold?: boolean) {
    const note = stickyNotes(board.shapes).get(id);
    if (note) {
      if (note.paper.locked || note.label.locked || (note.placeholder && (!text || text === "☐"))) return;
      const { paper, label } = layoutNote(note.paper,
        { ...note.label, text: text || NOTE_PROMPT, marks, bold: bold ?? note.label.bold });
      if (!text) paper.sticky = "placeholder";
      board.setShapes(current => transformTarget(
        transformTarget(current, id, () => label), paper.id, () => paper,
      ));
      return;
    }
    if (!text) {
      eraseShapes([id]);
      return;
    }
    updateShape(id, (shape) => shape.type === "text" ? { ...shape, text, marks, bold: bold ?? shape.bold } : shape);
  }

  function changeConnectorEnd(id: string, end: ConnectorEndpoint, point: Point, target?: string) {
    updateShape(id, (shape) => {
      if (!isConnector(shape)) return shape;
      const start = end === "start" ? point : shape;
      const finish = end === "end" ? point : { x: shape.x + shape.dx, y: shape.y + shape.dy };
      if (Math.hypot(finish.x - start.x, finish.y - start.y) < 5) return shape;
      return { ...setConnectorPoints(shape, start, finish), [end === "start" ? "startTarget" : "endTarget"]: target };
    });
  }

  function changeArrowBend(id: string, bend: Point) {
    updateShape(id, (shape) => (shape.type === "arrow" || shape.type === "line") ? { ...shape, bend } : shape);
  }

  function eraseShapes(ids: string[], historyGroup?: symbol) {
    const removed = includeNoteParts(board.shapes, ids);
    for (const shape of board.shapes) if (shape.locked) removed.delete(shape.id);
    board.setShapes((shapes) => shapes.filter((shape) => !removed.has(shape.id)).map((shape) =>
      updateShapeTargets(shape, (id) => removed.has(id) ? undefined : id)), historyGroup);
    setSelectedIds((current) => current.filter((id) => !removed.has(id)));
  }

  function eraseAt(ids: string[], from: Point, to: Point, radius: number, historyGroup: symbol) {
    const removed = includeNoteParts(board.shapes, ids);
    const token = crypto.randomUUID();
    board.setShapes((shapes) => {
      let index = 0;
      const remaining = shapes.flatMap((shape) => shape.locked ? [shape] : removed.has(shape.id) ? [] :
        eraseStroke(shape, from, to, radius, () => `${token}-${index++}`, eraseWhole));
      const remainingIds = new Set(remaining.map(({ id }) => id));
      return remaining.map((shape) => updateShapeTargets(shape, (id) => remainingIds.has(id) ? id : undefined));
    }, historyGroup);
  }

  function addShape(shape: Shape) {
    board.setShapes((shapes) => [...shapes, shape]);
  }

  useEffect(() => {
    function dismissMenus(event: PointerEvent | KeyboardEvent) {
      const escape = event instanceof KeyboardEvent;
      if (escape && event.key !== "Escape") return;
      // As seções internas de Tools não são menus flutuantes. Fechá-las no
      // pointerdown deslocaria os botões antes que recebessem o clique.
      editor.current?.querySelectorAll<HTMLDetailsElement>("details[open]:not(.lesson details)").forEach((menu) => {
        if (!escape && event.target instanceof Node && menu.contains(event.target)) return;
        menu.open = false;
        if (escape) menu.querySelector("summary")?.focus();
      });
    }
    window.addEventListener("pointerdown", dismissMenus, true);
    window.addEventListener("keydown", dismissMenus);
    return () => {
      window.removeEventListener("pointerdown", dismissMenus, true);
      window.removeEventListener("keydown", dismissMenus);
    };
  }, []);

  function moveShapes(ids: string[], delta: Point, historyGroup?: symbol) {
    board.setShapes((shapes) => moveConnectedShapes(shapes, ids, delta), historyGroup);
  }

  function duplicate() {
    const copies = duplicateShapes(board.shapes.filter(s => selectedIdSet.has(s.id) && !s.locked), PASTE_OFFSET);
    if (!copies.length) return;
    board.setShapes(current => [...current, ...copies]);
    setSelectedIds(copies.map(s => s.id));
    setTool("select");
  }

  // Uma sequência de setas (inclusive a repetição da tecla) vira um único passo de desfazer.
  const arrowMove = useRef<{ group: symbol; time: number } | null>(null);
  useEffect(() => {
    if (disabled || tool !== "select" || !selectedIds.length) return;
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
          document.querySelector("dialog[open]") || !canMoveWithArrows(event.target)) return;
      const step = event.shiftKey ? 10 : 1;
      const movement: Record<string, Point> = {
        ArrowUp:{x:0,y:-step}, ArrowDown:{x:0,y:step}, ArrowLeft:{x:-step,y:0}, ArrowRight:{x:step,y:0},
      };
      if (!Object.hasOwn(movement,event.key)) return;
      event.preventDefault();
      const last = arrowMove.current;
      const group = last && (event.repeat || event.timeStamp - last.time < 500) ? last.group : Symbol("arrow-move");
      arrowMove.current = { group, time: event.timeStamp };
      moveShapes(selectedIds, movement[event.key], group);
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });

  const saveError = (server || board.saveConflict) && board.saveError
    ? board.saveError
    : "Não foi possível salvar as últimas alterações.";

  function reloadServerBoard() {
    if (!window.confirm(server ? "Carregar a versão do servidor e descartar as alterações locais?" :
      "Descartar as alterações desta aba e carregar a versão salva no navegador?")) return;
    setSelectedIds([]);
    board.retryLoad();
  }

  return (
    <main ref={editor} className="app board-editor" data-night={surface.dark} data-focus={focusMode}>
      {focusMode && <button className="leave-focus" onClick={() => setFocusMode(false)}>Sair do foco · Esc</button>}
      <header className="app-header">
        <div className="studio-brand"><b aria-hidden="true">W</b>Whiteboard</div>
        <h1 className="board-title" title={boardName}>{boardName}</h1>
        <div className="board-library">
          {navigation?.(board.dirty || importing || replaced)}
        </div>
        <div className="board-header-controls">
          {!disabled && !board.saveFailed && (
            <span className="save-status" role="status">
              {board.dirty ? "Salvando…" : <>Salvo<span className="save-status-location">{server ? " no servidor" : " neste navegador"}</span></>}
            </span>
          )}
          <button className="studio-control" title="Modo foco (F)" aria-label="Modo foco" onClick={() => setFocusMode(true)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"/></svg>
          </button>
          <button className="studio-control" title="Alternar tema" aria-label="Tema escuro" aria-pressed={surface.dark} onClick={() => setSurfacePercent(surface.dark ? 50 : 100)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18Z" fill="currentColor"/></svg>
          </button>
          {!disabled && !board.saveFailed && <SaveTime dirty={board.dirty}/>}
          <details className="board-actions" onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.currentTarget.open = false;
            event.currentTarget.querySelector("summary")?.focus();
          }} onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
          }}>
            <summary title="Ações do quadro">Ações do quadro
              <svg className="board-actions-icon" aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
                <circle cx="5" cy="12" r="1.5" />
                <circle cx="12" cy="12" r="1.5" />
                <circle cx="19" cy="12" r="1.5" />
              </svg>
            </summary>
            <div className="board-action-list">
              <button className="mobile-focus" type="button" onClick={event => { closeBoardActions(event.currentTarget); setFocusMode(true); }}>Modo foco</button>
              <div className="board-appearance">
                <label className="board-surface">
                  <span className="surface-label">Fundo</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={surfacePercent}
                    aria-label="Fundo da lousa"
                    aria-valuetext={`${surfacePercent}%`}
                    onChange={(event) => setSurfacePercent(event.currentTarget.valueAsNumber)}
                  />
                  <span aria-hidden="true">{surfacePercent}%</span>
                </label>
                <label className="board-grid-toggle">
                  <input type="checkbox" checked={showGrid} onChange={(event) => setShowGrid(event.currentTarget.checked)} />
                  Mostrar grade
                </label>
                <label className="board-grid-toggle" title="Ignore a palma da mão ao escrever com uma caneta digital">
                  <input type="checkbox" checked={penOnly} onChange={event => setPenOnly(event.target.checked)} />
                  Rejeitar toque da palma
                </label>
              </div>
              <button type="button" disabled={disabled || !board.shapes.length} onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect();
                closeBoardActions(event.currentTarget);
                setMenu({ x: rect.x, y: rect.y });
              }}>Organizar elementos</button>
              <button type="button" disabled={disabled || importing} onClick={event => {
                closeBoardActions(event.currentTarget);
                pdfInput.current?.click();
              }}>Importar PDF</button>
              <button type="button" onClick={event => {
                closeBoardActions(event.currentTarget);
                guide.current?.showModal();
              }}>Ajuda e personalização</button>
              <button type="button" disabled={!canExport && !board.saveConflict} onClick={(event) => {
                closeBoardActions(event.currentTarget);
                exportDialog.current?.showModal();
              }}>Exportar</button>
              <button type="button" disabled={disabled} onClick={event => {
                closeBoardActions(event.currentTarget);
                flushSync(() => {
                  setTool("select");
                  setShowObjects(true);
                });
                objects.current?.showModal();
              }}>Objetos e camadas</button>
              <button type="button" className="delete-board" disabled={disabled || board.dirty || importing || deleteDisabled} onClick={(event) => {
                closeBoardActions(event.currentTarget);
                onDeleteBoard();
              }}>{deleting ? "Excluindo…" : "Excluir quadro"}</button>
            </div>
          </details>
        </div>
      </header>

      {menu && !disabled && <SelectionMenu point={menu} count={chosen.length} units={units.length} grouped={grouped}
        run={selectionAction} close={() => setMenu(undefined)} />}
      {showObjects && <Objects onClose={() => {
        setShowObjects(false);
        boardArea.current?.focus({ preventScroll:true });
      }} dialog={objects} shapes={board.shapes} selected={selectedIdSet} select={setSelectedIds}
        replace={board.setShapes} update={updateShape} duplicate={duplicate} disabled={disabled}/>}
      <dialog ref={tabNotice} className="board-dialog" aria-labelledby="board-tab-title" aria-describedby="board-tab-message">
        <h2 id="board-tab-title">Quadro aberto em duas abas</h2>
        <p id="board-tab-message">{replaced && blocked
          ? "A outra aba tem alterações pendentes. Aguarde o salvamento nela e recarregue esta página."
          : replaced
          ? "Este quadro foi aberto em outra aba. A edição foi desativada nesta aba."
          : "A edição deste quadro passou para esta aba."}</p>
        <form method="dialog"><button>OK</button></form>
      </dialog>
      <input hidden type="file" accept="application/pdf,.pdf" ref={pdfInput} aria-label="Arquivo PDF" onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) void importPdf(file);
      }} />
      <dialog className="board-dialog" ref={pdfDialog} onCancel={() => pdfTask.current?.abort()} aria-label="Importação de PDF">
        <p role="status">{pdfStatus}</p>
        <button onClick={() => pdfTask.current?.abort()}>Cancelar</button>
      </dialog>
      <dialog ref={exportDialog} className="board-dialog" aria-labelledby="board-export-title">
        <h2 id="board-export-title">Exportar quadro</h2>
        <div className="board-dialog-actions">
          <button type="button" onClick={() => {
            exportDialog.current?.close();
            setExportError("");
            void downloadBackup(board.shapes).catch(error =>
              setExportError(error instanceof Error ? error.message : "Não foi possível gerar a cópia JSON."));
          }}>Quadro (JSON)</button>
          <button type="button" disabled={!canExport} onClick={() => {
            exportDialog.current?.close();
            void exportPng();
          }}>Imagem (PNG)</button>
          <form method="dialog"><button>Cancelar</button></form>
        </div>
      </dialog>
      {deleteError && <p role="alert" className="message">{deleteError}</p>}
      {(exportError || imageError) && (
        <div className="message file-warning">
          <p role="alert">{[exportError, imageError].filter(Boolean).join(" ")}</p>
          <button type="button" onClick={() => {
            setExportError("");
            setImageError("");
            boardArea.current?.focus({ preventScroll: true });
          }}>Fechar</button>
        </div>
      )}
      {board.loading && <p role="status">Carregando quadro…</p>}
      {board.loadFailed && (
        <div className="message">
          <p role="alert">Não foi possível abrir o quadro salvo.</p>
          <button type="button" onClick={board.retryLoad}>Tentar novamente</button>
        </div>
      )}
      {!replaced && board.saveFailed && !board.loading && !board.loadFailed && (
        <div className="message">
          <p role="alert">{saveError}</p>
          {board.saveConflict ? (
            <button type="button" onClick={reloadServerBoard}>{server ? "Carregar versão do servidor" : "Carregar versão salva"}</button>
          ) : (
            <button type="button" onClick={board.retrySave}>Tentar salvar novamente</button>
          )}
        </div>
      )}

      <div className="board-workspace">
        <Toolbar
          guide={guide}
          eraseWhole={eraseWhole}
          onEraseWhole={setEraseWhole}
          recognizeShapes={recognizeShapes}
          onRecognizeShapes={setRecognizeShapes}
          activeTool={tool}
          strokeWidth={strokeWidth}
          onToolChange={setTool}
          disabled={disabled}
          note={note}
          onNoteChange={changeNote}
          onDuplicate={duplicate}
          style={selected?.type === "image" ? undefined : note?.label ?? selected ?? groupStyle ?? drawingStyle}
          mixedColors={!note && Boolean(mixedColors)}
          styleType={note ? "text" : selected?.type ?? tool}
          onImportImage={(file) => void importImage(file)}
          importing={importing}
          onStyleChange={changeStyle}
          onStrokeWidthChange={changeStrokeWidth}
          onUndo={board.canUndo ? board.undo : undefined}
          onRedo={board.canRedo ? board.redo : undefined}
          onDelete={tool === "select" && selectedIds.length ? () => eraseShapes(selectedIds) : undefined}
        />
        <div
          className="board-area"
          ref={boardArea}
          tabIndex={0}
          inert={replaced}
          onContextMenu={(event) => {
            const layer = drawingLayer.current;
            const stage = layer?.getStage();
            if (!stage || !layer || disabled || !(event.target instanceof HTMLCanvasElement)) return;
            event.preventDefault();
            const bounds = stage.container().getBoundingClientRect();
            const hit = layer.getIntersection({ x: event.clientX - bounds.x, y: event.clientY - bounds.y });
            const id = hit?.findAncestor(".board-shape")?.id();
            if (id && !selectedIdSet.has(id)) {
              const group = board.shapes.find((shape) => shape.id === id)?.groupId;
              setSelectedIds(group ? board.shapes.filter((shape) => shape.groupId === group).map((shape) => shape.id) : [id]);
            }
            setTool("select");
            setMenu({ x: event.clientX, y: event.clientY });
          }}
          onPointerDownCapture={(event) => {
            if (event.button === 0 && event.target instanceof Element && event.target.matches(".quadro, .board-stage canvas")) {
              event.currentTarget.focus({ preventScroll: true });
            }
          }}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget || !event.ctrlKey || event.altKey || event.metaKey) return;
            const zoomIn = event.key === "+" || event.key === "=";
            if (!zoomIn && event.key !== "-") return;
            event.preventDefault();
            zoomTo((value) => stepZoom(value, zoomIn ? 1 : -1));
          }}
        >
          <Whiteboard
            eraseWhole={eraseWhole}
            recognizeShapes={recognizeShapes}
            penOnly={penOnly}
            onDraftChange={setDraftActive}
            loading={board.loading || board.loadFailed}
            onRotate={(id, rotation) => updateShape(id, shape => ({ ...shape, rotation }))}
            exportingPng={exportingPng}
            viewKey={viewKey}
            layer={drawingLayer}
            tool={tool}
            drawingStyle={drawingStyle}
            strokeWidth={strokeWidth}
            scale={zoom / 100}
            offset={offset}
            onViewChange={changeView}
            alignment={alignment}
            surface={surface}
            showGrid={showGrid}
            onErase={eraseAt}
            selectedIds={exportingPng ? [] : selectedIds}
            onSelect={setSelectedIds}
            shapes={board.shapes}
            disabled={disabled}
            onAdd={addShape}
            onAddMany={(items) => {
              board.setShapes((current) => [...current, ...items]);
              setTool("select");
              setSelectedIds([]);
            }}
            onTextEdit={editText}
            onMove={moveShapes}
            onImageResize={changeImageSize}
            onResize={changeShapeSize}
            onTextResize={changeTextSize}
            onNoteResize={resizeNote}
            onArrowBend={changeArrowBend}
            onConnectorEnd={changeConnectorEnd}
          />
          {!disabled && <ClassTools withFullLayer={withFullLayer} shapes={board.shapes} setShapes={board.setShapes} boardId={boardId}
            layer={drawingLayer} scale={zoom/100} onViewChange={changeView}
            alignment={alignment} onAlignmentChange={setAlignment}
            onClear={(select) => { setSelectedIds([]); if (select) setTool("select"); }}/>}
          <div className="selection-announcement" aria-live="polite">
            {!disabled && selected && <span className="object-announcement">{objectName(selected)} selecionado</span>}
            {!disabled && tool === "select" && selectedIds.length > 1 && !note && (
              <span className="selection-count">{selectedIds.length} elementos selecionados</span>
            )}
          </div>
          <span className="studio-count">{board.shapes.length} {board.shapes.length === 1 ? "elemento" : "elementos"}</span>
          <div className="zoom-controls" role="group" aria-label="Zoom do quadro">
            <button
              type="button"
              aria-label="Diminuir zoom"
              disabled={zoom <= MIN_ZOOM}
              onClick={() => zoomTo((value) => stepZoom(value, -1))}
            >−</button>
            <button type="button" className="zoom-reset" title="Restaurar zoom para 100%" onClick={() => zoomTo(100)}>
              {Math.round(zoom)}%
            </button>
            <button
              type="button"
              aria-label="Aumentar zoom"
              disabled={zoom >= MAX_ZOOM}
              onClick={() => zoomTo((value) => stepZoom(value, 1))}
            >+</button>
            {(["Desfazer", "Refazer"] as const).map((label, index) => (
              <button key={label} type="button" className="history-button"
                aria-label={label} title={index ? "Refazer (Ctrl + Y)" : "Desfazer (Ctrl + Z)"}
                disabled={disabled || !(index ? board.canRedo : board.canUndo)}
                onClick={index ? board.redo : board.undo}>
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path transform={index ? "translate(24 0) scale(-1 1)" : undefined}
                    d="M9 4 4 9l5 5M4 9h10a6 6 0 0 1 6 6v4" />
                </svg>
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="instructions">
        {!disabled && (tool !== "select" || selectedIds.length === 1) && <>
          {selected?.type === "text" ? "Arraste as laterais para ajustar a quebra de linha ou os cantos para mudar o tamanho. Dê dois cliques para editar." :
            selected?.type === "line" ? "Arraste uma das pontas roxas para reposicionar ou conectar a linha. O ponto branco ajusta a curva." :
            selected?.type === "arrow" ? "Arraste uma das pontas roxas para reposicionar ou conectar a seta. O ponto branco ajusta a curva." :
            selected?.type === "image" ? "Arraste a alça no canto da imagem para redimensionar." :
            selected && ["square", "rectangle", "circle"].includes(selected.type)
              ? "Arraste a alça roxa para redimensionar a forma." : instructions[tool]}
          {strokeWidth !== undefined && ` ${tool === "erase" ? "Diâmetro" : "Espessura"}: ${strokeWidth} px (+ / −).`}
        </>}
      </p>
    </main>
  );
}
