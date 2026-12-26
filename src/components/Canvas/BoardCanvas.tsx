import Rulers from "./Rulers";
import { patternSize, pinchView, startPinch, touchPair, type BoardPattern, type PinchStart } from "../../utils/boardView";
import { align, type Alignment } from "./alignment";
import { recognizeStroke } from "./recognizeStroke";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { fitNote, noteHeight, stickyNotes, type StickyNote } from "../../utils/stickyNotes";
import type { Layer as KonvaLayer } from "konva/lib/Layer";
import type { KonvaEventObject } from "konva/lib/Node";
import { Circle, Group, Layer, Rect, Stage } from "react-konva/lib/ReactKonvaCore.js";
import { expandSelection, isConnector, moveConnectedShapes, type ConnectorEndpoint } from "../../utils/connectors";
import { findMarkedText } from "../../utils/markerAttachment";
import BoardShape, { type NoteFrame } from "../Shapes/BoardShape";
import InlineTextEditor from "./InlineTextEditor";
import { inViewport, viewportBounds } from "./viewport";
import { createDrawing, DEFAULT_FONT_SIZE, DEFAULT_TEXT_WIDTH, FONTS, MAX_STROKE_POINTS, type FreehandTool, type TextGeometry, type TextMark, type DrawingTool, type ElementStyle, type Point, type Shape, type Tool } from "../../types/shapes";

/** Distância máxima, em pixels de tela, para um gesto ainda contar como clique. */
const CLICK_TOLERANCE = 3;
/** Tamanho mínimo, em pixels de tela, para uma forma desenhada ser criada. */
const MIN_DRAWING_PIXELS = 5;

type ConnectorSnap = { point: Point; target?: string; bounds?: ReturnType<typeof selectionBounds> };

type Gesture = {
  pointerId: number;
  start: Point;
  current: Point;
} & (
  | { type: DrawingTool; style?: ElementStyle; diamond?: boolean; snaps?: [ConnectorSnap, ConnectorSnap] }
  | { type: FreehandTool; style?: ElementStyle; points: number[]; strokeWidth: number }
  | { type: "move"; ids: string[]; clickedId: string }
  | { type: "marquee" }
);

type StrokeGesture = Extract<Gesture, { points: number[] }>;

function addStrokePoint(gesture: StrokeGesture, point: Point) {
  const { points, start } = gesture;
  const x = point.x - start.x;
  const y = point.y - start.y;
  if (points.length >= MAX_STROKE_POINTS * 2 ||
      Math.hypot(x - points[points.length - 2], y - points[points.length - 1]) < 0.5) return points;
  return [...points, x, y];
}

function makeStroke(gesture: StrokeGesture, id: string, points: number[]): Shape {
  return {
    id, type: gesture.type, ...gesture.start, ...gesture.style,
    points, strokeWidth: gesture.strokeWidth,
  };
}

function getEraserCursor(radius: number) {
  const center = radius + 1;
  const size = center * 2;
  const circle = `cx="${center}" cy="${center}" r="${radius}" fill="none"`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle ${circle} stroke="white" stroke-width="2"/><circle ${circle} stroke="#293452"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${center} ${center}, default`;
}

type EraseGesture = {
  pending: boolean;
  historyGroup: symbol;
  pointerId: number;
  previous: Point;
  erased: Set<string>;
  refreshHitCanvas: boolean;
};

type PanGesture = {
  pointerId: number;
  start: Point;
  origin: Point;
};

type BoardCanvasProps = {
  loading: boolean;
  onDraftChange: (active: boolean) => void;
  onRotate: (id: string, degrees: number) => void;
  eraseWhole: boolean;
  recognizeShapes: boolean;
  penOnly: boolean;
  viewKey: string;
  exportingPng: boolean;
  layer: RefObject<KonvaLayer | null>;
  tool: Tool;
  drawingStyle?: ElementStyle;
  strokeWidth?: number;
  scale: number;
  offset: Point;
  /** Move a visualização; `scale` é informado apenas quando o gesto também altera o zoom. */
  onViewChange: (offset: Point, scale?: number) => void;
  alignment: Alignment;
  surface: { color: string; dark: boolean };
  pattern: BoardPattern;
  onErase: (ids: string[], from: Point, to: Point, radius: number, historyGroup: symbol) => void;
  selectedIds: string[];
  onSelect: (ids: string[]) => void;
  shapes: Shape[];
  disabled: boolean;
  onAdd: (shape: Shape) => void;
  onAddMany: (items: Shape[]) => void;
  onTextEdit: (id: string, text: string, marks: TextMark[], bold?: boolean) => void;
  onMove: (ids: string[], delta: Point) => void;
  onImageResize: (id: string, width: number, height: number) => void;
  onResize: (id: string, point: Point) => void;
  onTextResize: (id: string, geometry: TextGeometry) => void;
  onNoteResize: (id: string, frame: NoteFrame) => void;
  onConnectorEnd: (id: string, end: ConnectorEndpoint, point: Point, target?: string) => void;
  onArrowBend: (id: string, bend: Point) => void;
};

type TextDraft = {
  text: string; marks: TextMark[]; bold?: boolean; original?: string;
  position: Point & ElementStyle & { id?: string };
  paper: Extract<Shape, { type: "rectangle" }> | null;
};

function readDraft(key: string, shapes: Shape[]): TextDraft | undefined {
  try {
    const draft = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (!draft || !Number.isFinite(draft.position?.x) || !Number.isFinite(draft.position?.y) ||
        typeof draft.text !== "string" || !Array.isArray(draft.marks)) return;
    if (draft.position.id && !shapes.some(item => item.id === draft.position.id &&
        item.type === "text" && !item.locked && item.text === draft.original)) return;
    return draft;
  } catch { /* O armazenamento da sessão pode estar indisponível. */ }
}

function selectionBounds(start: Point, end: Point) {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  };
}

export default function BoardCanvas({
  loading, onDraftChange, onRotate, eraseWhole, recognizeShapes, penOnly, viewKey, exportingPng, onAddMany,
  layer, tool, drawingStyle, strokeWidth, scale, offset, onViewChange, alignment, surface, pattern, onErase, selectedIds, onSelect,
  shapes, disabled, onAdd, onTextEdit, onMove, onImageResize, onResize, onTextResize, onNoteResize, onArrowBend, onConnectorEnd,
}: BoardCanvasProps) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    function preventPageGesture(event: Event) {
      if (event.target instanceof Element && event.target.closest(".inline-text-editor, input, textarea")) return;
      if ("touches" in event && (event as TouchEvent).touches.length < 2) return;
      if (event.cancelable) event.preventDefault();
    }
    // Safari pode reconhecer uma pinça do navegador independentemente dos PointerEvents.
    const events = ["touchstart", "touchmove", "gesturestart", "gesturechange"] as const;
    for (const event of events) element.addEventListener(event, preventPageGesture, { passive: false });
    return () => {
      for (const event of events) element.removeEventListener(event, preventPageGesture);
    };
  }, []);
  const [panning, setPanning] = useState(false);
  const panGesture = useRef<PanGesture | null>(null);
  const pen = useRef<number | null>(null);
  const touches = useRef(new Map<number, Point>());
  const pinch = useRef<PinchStart | null>(null);
  // Depois de uma pinça, os dedos remanescentes não devem desenhar nem editar.
  const suppressTouch = useRef(false);

  function releasePointer(id: number) {
    if (pen.current === id) pen.current = null;
    if (!touches.current.delete(id)) return;
    pinch.current = null;
    if (touches.current.size === 0) suppressTouch.current = false;
  }

  const eraseGesture = useRef<EraseGesture | null>(null);
  const touchText = useRef<{ pointerId: number; start: Point; hit?: string } | null>(null);
  const eraserRadius = (tool === "erase" ? strokeWidth ?? 16 : 16) / 2;
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [endpointSnap, setEndpointSnap] = useState<ConnectorSnap>();
  const [caveatReady, setCaveatReady] = useState(false);
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [pendingNote, setPendingNote] = useState<Extract<Shape, { type: "rectangle" }> | null>(null);
  const notes = useMemo(() => stickyNotes(shapes), [shapes]);
  const [draftHeight, setDraftHeight] = useState(0);
  const [textPosition, setTextPosition] = useState<(Point & ElementStyle & { id?: string; text?: string; marks?: TextMark[]; width?: number; rotation?: number }) | null>(null);
  const draftKey = viewKey + ":draft";
  const [recovered, setRecovered] = useState<{text: string; marks: TextMark[]; bold?: boolean}>();
  // Recupera, uma única vez após o carregamento, o texto que estava sendo digitado antes de recarregar.
  const [draftChecked, setDraftChecked] = useState(false);
  if (!draftChecked && !loading && !disabled) {
    setDraftChecked(true);
    const draft = readDraft(draftKey, shapes);
    if (draft) {
      setPendingNote(draft.paper);
      setTextPosition(draft.position);
      setRecovered(draft);
    }
  }
  const saveDraft = useCallback((text: string, marks: TextMark[], bold?: boolean) => {
    if (!textPosition || disabled) return;
    onDraftChange(true);
    try {
      const item = textPosition.id && shapes.find(shape => shape.id === textPosition.id);
      const original = item && item.type === "text" ? item.text : undefined;
      sessionStorage.setItem(draftKey, JSON.stringify({
        text, marks, bold, original, position: textPosition, paper: pendingNote,
      }));
    } catch { /* A proteção de edição entre abas permanece ativa. */ }
  }, [draftKey, textPosition, pendingNote, disabled, onDraftChange, shapes]);

  function closeEditor() {
    setPendingNote(null);
    setTextPosition(null);
    setDraftHeight(0);
    setRecovered(undefined);
    onDraftChange(false);
    if (!disabled) {
      try { sessionStorage.removeItem(draftKey); } catch { /* Armazenamento opcional. */ }
    }
  }

  useEffect(() => {
    let active = true;
    void document.fonts.load("16px Caveat").then((fonts) => {
      if (active && fonts.length) setCaveatReady(true);
    }).catch(() => {
      // A pilha da fonte mantém o texto legível caso o arquivo falhe.
    });
    return () => { active = false; };
  }, []);

  useLayoutEffect(() => {
    if (!container.current) return;
    const initial = container.current.getBoundingClientRect();
    setDimensions({width:initial.width,height:initial.height});
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setDimensions(old => old.width === width && old.height === height ? old : {width,height});
    });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, []);

  const [guides, setGuides] = useState<Partial<Point>>({});
  // Callback estável para que os textos memorizados não renderizem a cada movimento do ponteiro.
  const latestTextEdit = useRef(onTextEdit);
  useLayoutEffect(() => { latestTextEdit.current = onTextEdit; });
  const checklistChange = useCallback((id: string, text: string, marks: TextMark[]) => latestTextEdit.current(id, text, marks), []);

  function editNote(note: StickyNote) {
    if (note.paper.locked || note.label.locked) return;
    if (expandSelection(shapes, [note.paper.id]).length > 2) return;
    onSelect([note.paper.id, note.label.id]);
    setTextPosition(note.placeholder ? { ...note.label, text: note.label.text === "☐" ? "☐ " : "", marks: [] } : note.label);
  }

  function editText(id?: string) {
    if (disabled || tool !== "select" || textPosition) return;
    const target = selectionTarget(id);
    const note = target && notes.get(target);
    if (note) return editNote(note);
    const shape = shapes.find(item => item.id === target);
    if (shape?.type !== "text" || shape.locked) return;
    onSelect(expandSelection(shapes, [shape.id]));
    setTextPosition(shape);
  }

  function adjusted(point: Point, active: Gesture) {
    if ("points" in active || active.type === "marquee" || alignment === "free") return point;
    if (active.type === "move" && point.x === active.start.x && point.y === active.start.y) return point;
    const snap = align(point, alignment, scale, shapes, active.type === "move" ? active.ids : [], active.start);
    setGuides(snap.guides);
    return snap.result;
  }

  function stopPan(pointerId: number) {
    if (panGesture.current?.pointerId !== pointerId) return;
    panGesture.current = null;
    setPanning(false);
  }

  function eraseAlong(event: KonvaEventObject<PointerEvent>) {
    const active = eraseGesture.current;
    const canvasLayer = layer.current;
    const point = canvasLayer?.getStage()?.getPointerPosition();
    if (!active || active.pointerId !== event.evt.pointerId || !canvasLayer || !point) return;

    const { previous, erased } = active;
    const dx = point.x - previous.x;
    const dy = point.y - previous.y;
    if (active.pending && event.evt.type === "pointermove" && Math.hypot(dx,dy) < 5) return;
    if (!active.pending && !dx && !dy && event.evt.type !== "pointerdown") return;
    active.pending = false;
    if (active.refreshHitCanvas) {
      // O canvas de interação pode conservar pixels de elementos removidos até o próximo quadro.
      canvasLayer.drawHit();
      active.refreshHitCanvas = false;
    }
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 2));
    const hits: string[] = [];
    for (let index = 1; index <= steps; index++) {
      const node = canvasLayer.getIntersection({
        x: previous.x + dx * index / steps,
        y: previous.y + dy * index / steps,
      });
      const group = node?.findAncestor(".board-shape");
      const id = !eraseWhole && group?.hasName("freehand-stroke") ? undefined : group?.id();
      if (id && !erased.has(id)) {
        erased.add(id);
        hits.push(id);
      }
    }
    active.previous = point;
    // Uma edição pode deixar o canvas de interação desatualizado até a próxima pintura.
    active.refreshHitCanvas = true;
    const inverse = canvasLayer.getAbsoluteTransform().copy().invert();
    onErase(hits, inverse.point(previous), inverse.point(point), eraserRadius / scale, active.historyGroup);
  }

  function stopErase(pointerId: number) {
    if (eraseGesture.current?.pointerId === pointerId) eraseGesture.current = null;
  }

  function selectionTarget(id: string | undefined) {
    if (!id) return;
    const shape = shapes.find((item) => item.id === id);
    if (shape?.type === "marker" && shape.textTarget &&
        shapes.some((item) => item.id === shape.textTarget && item.type === "text")) {
      return shape.textTarget;
    }
    return id;
  }

  function beginText(start: Point, hit?: string) {
    const note = hit && notes.get(hit);
    if (note) return editNote(note);
    if (tool === "sticky") {
      const groupId = crypto.randomUUID();
      setPendingNote({ id: crypto.randomUUID(), groupId, type: "rectangle", ...start, width: 220, height: 180,
        fillColor: surface.dark ? "#624c13" : "#fff2a6", color: "#d7b648" });
      setTextPosition({ x: start.x + 12, y: start.y + 12, width: 196, font: "caveat", fontSize: 24, color: drawingStyle?.color });
    } else if (tool === "text") setTextPosition({ ...start, ...drawingStyle });
  }

  function startGesture(event: KonvaEventObject<PointerEvent>) {
    if (disabled || tool === "hand" || gesture || eraseGesture.current || textPosition || event.evt.button !== 0) return;
    const pointer = layer.current?.getRelativePointerPosition();
    if (!pointer) return;
    const start = alignment === "grid" && ["rectangle","diamond","sticky","circle","arrow","line","text"].includes(tool)
      ? align(pointer, alignment, scale, shapes, [], pointer).result : pointer;

    const hit = tool === "select" || tool === "text" || tool === "sticky"
      ? selectionTarget(event.target.findAncestor(".board-shape")?.id()) : undefined;
    if (tool === "text" || tool === "sticky") {
      event.evt.preventDefault();
      if (event.evt.pointerType === "touch") {
        touchText.current = { pointerId:event.evt.pointerId, start, hit };
      } else beginText(start, hit);
      return;
    }

    if (tool === "erase") {
      const point = layer.current?.getStage()?.getPointerPosition();
      if (!point) return;
      const { pointerId, target } = event.evt;
      const pending = event.evt.pointerType === "touch";
      eraseGesture.current = { pending, historyGroup: Symbol(), pointerId, previous: point, erased: new Set(), refreshHitCanvas: false };
      if (target instanceof Element) target.setPointerCapture(pointerId);
      if (!pending) eraseAlong(event);
      return;
    }

    const pointerId = event.evt.pointerId;
    const base = { pointerId, start, current: start };
    if (tool === "select") {
      const shapeId = hit;
      if (!shapeId) {
        onSelect([]);
        setGesture({ ...base, type: "marquee" });
      } else if (event.evt.shiftKey || event.evt.metaKey) {
        const group = new Set(expandSelection(shapes, [shapeId]));
        onSelect(selectedIds.includes(shapeId)
          ? selectedIds.filter((id) => !group.has(id))
          : [...new Set([...selectedIds, ...group])]);
        return;
      } else {
        const selection = expandSelection(shapes, selectedIds.includes(shapeId) ? selectedIds : [shapeId]);
        onSelect(selection);
        const ids = selection.filter(id => !shapes.find(s => s.id === id)?.locked);
        if (!ids.length) return;
        setGesture({ ...base, type: "move", ids, clickedId: shapeId });
      }
    } else if (tool === "pencil" || tool === "marker") {
      setGesture({ ...base, type: tool, style: drawingStyle, points: [0, 0], strokeWidth: strokeWidth ?? 3 });
    } else {
      setGesture({ ...base, type: tool === "diamond" ? "rectangle" : tool, diamond: tool === "diamond", style: drawingStyle });
    }

    if (event.evt.target instanceof Element) {
      event.evt.target.setPointerCapture(pointerId);
    }
  }

  function updateGesture(event: KonvaEventObject<PointerEvent>) {
    if (disabled) return;
    if (eraseGesture.current) {
      if (event.evt.buttons & 1) eraseAlong(event);
      else stopErase(event.evt.pointerId);
      return;
    }
    if (!gesture || event.evt.pointerId !== gesture.pointerId) return;
    const raw = layer.current?.getRelativePointerPosition();
    const current = raw && adjusted(raw, gesture);
    if (!current) return;
    const snaps = gesture.type === "line" || gesture.type === "arrow"
      ? connectorSnaps(gesture.start, current) : undefined;
    const samples = event.evt.pointerType === "pen" && "points" in gesture
      ? event.evt.getCoalescedEvents?.().map(sample => ({
        x: current.x + (sample.clientX - event.evt.clientX) / scale,
        y: current.y + (sample.clientY - event.evt.clientY) / scale,
      })) : undefined;
    setGesture((active) => {
      if (!active || active.pointerId !== event.evt.pointerId) return active;
      if (!("points" in active)) return { ...active, current, snaps };
      let points = active.points;
      for (const point of samples ?? []) points = addStrokePoint({ ...active, points }, point);
      points = addStrokePoint({ ...active, points }, current);
      return points === active.points ? active : { ...active, points, current };
    });
  }

  function snapConnectorPoint(point: Point): ConnectorSnap {
    const canvasLayer = layer.current;
    if (!canvasLayer) return { point };
    const targets = new Set(shapes.filter((shape) => !isConnector(shape)).map(({ id }) => id));
    let snap: ConnectorSnap = { point };
    let bestDistance = 10 / scale;
    const nodes = canvasLayer.find(".board-shape");
    for (const node of nodes.reverse()) {
      if (!targets.has(node.id())) continue;
      const bounds = node.getClientRect({ relativeTo: canvasLayer, skipShadow: true });
      const closest = {
        x: Math.max(bounds.x, Math.min(point.x, bounds.x + bounds.width)),
        y: Math.max(bounds.y, Math.min(point.y, bounds.y + bounds.height)),
      };
      const distance = Math.hypot(closest.x - point.x, closest.y - point.y);
      if (distance >= bestDistance) continue;
      snap = { point: closest, target: node.id(), bounds };
      bestDistance = distance;
      if (distance === 0) break;
    }
    return snap;
  }

  function connectorSnaps(from: Point, to: Point): [ConnectorSnap, ConnectorSnap] | undefined {
    const start = snapConnectorPoint(from);
    const end = snapConnectorPoint(to);
    return Math.max(Math.abs(start.point.x - end.point.x), Math.abs(start.point.y - end.point.y)) >= 5
      ? [start, end] : undefined;
  }

  function finishGesture(event: KonvaEventObject<PointerEvent>) {
    // O Konva também emite pointerup ao cancelar um ponteiro sobre uma forma.
    if (event.evt.type === "pointercancel") return;
    if (eraseGesture.current) {
      if (!disabled) eraseAlong(event);
      stopErase(event.evt.pointerId);
      return;
    }
    if (!gesture || event.evt.pointerId !== gesture.pointerId) return;
    setGesture(null);
    const raw = layer.current?.getRelativePointerPosition();
    const current = raw && adjusted(raw, gesture);
    setGuides({});
    if (disabled || !current) return;

    if (gesture.type === "move") {
      // Um tremor de poucos pixels na tela é um clique, não um arrasto (evita mover e encaixar na grade).
      const click = !raw || Math.hypot(raw.x - gesture.start.x, raw.y - gesture.start.y) * scale <= CLICK_TOLERANCE;
      const note = notes.get(gesture.clickedId);
      if (note && click) {
        editNote(note);
        return;
      }
      const delta = { x: current.x - gesture.start.x, y: current.y - gesture.start.y };
      if (!click && (delta.x || delta.y)) onMove(gesture.ids, delta);
      else onSelect(expandSelection(shapes, [gesture.clickedId]));
      return;
    }

    if (gesture.type === "marquee") {
      const canvasLayer = layer.current;
      const area = selectionBounds(gesture.start, current);
      if (!canvasLayer || !area.width || !area.height) return;

      const mounted = new Set<string>();
      const ids = canvasLayer.find(".board-shape").filter((node) => {
        mounted.add(node.id());
        const bounds = node.getClientRect({ relativeTo: canvasLayer });
        return bounds.x < area.x + area.width && bounds.x + bounds.width > area.x &&
          bounds.y < area.y + area.height && bounds.y + bounds.height > area.y;
      }).map((node) => node.id());
      // Elementos fora da tela não estão montados; o marquee pode ter passado da borda do canvas.
      const areaBounds = { left: area.x, top: area.y, right: area.x + area.width, bottom: area.y + area.height };
      for (const shape of shapes) if (!mounted.has(shape.id) && inViewport(shape, areaBounds)) ids.push(shape.id);
      onSelect(expandSelection(shapes, ids));
      return;
    }

    if ("points" in gesture) {
      const stroke = makeStroke(gesture, crypto.randomUUID(), addStrokePoint(gesture, current));
      const canvasLayer = layer.current;
      const textTarget = stroke.type === "marker" && canvasLayer ? findMarkedText(canvasLayer, stroke) : undefined;
      onAdd(textTarget && stroke.type === "marker" ? { ...stroke, textTarget }
        : recognizeShapes ? recognizeStroke(stroke) : stroke);
      return;
    }

    const shape = createDrawing(crypto.randomUUID(), gesture.type, gesture.start, current, MIN_DRAWING_PIXELS / scale);
    if (!shape) return;
    if (!isConnector(shape)) {
      onAdd(shape.type === "rectangle" && gesture.diamond
        ? { ...shape, ...gesture.style, diamond: true }
        : { ...shape, ...gesture.style });
      return;
    }
    const [start, end] = connectorSnaps(gesture.start, current) ?? [];
    const snapped = start && end && createDrawing(shape.id, shape.type, start.point, end.point, MIN_DRAWING_PIXELS / scale);
    onAdd(snapped && isConnector(snapped)
      ? { ...snapped, ...gesture.style, startTarget: start.target, endTarget: end.target }
      : { ...shape, ...gesture.style });
  }

  const drawing = gesture?.type === "move" || gesture?.type === "marquee" ? null : gesture;
  const drawingSnaps = drawing && "snaps" in drawing ? drawing.snaps : undefined;
  const snapHighlights = disabled ? [] : endpointSnap ? [endpointSnap] : drawingSnaps ?? [];
  const snapColor = surface.dark ? "#d4c6ff" : "#2563eb";
  const preview = drawing
    ? "points" in drawing
      ? makeStroke(drawing, "preview", drawing.points)
      : createDrawing("preview", drawing.type, drawingSnaps?.[0].point ?? drawing.start,
        drawingSnaps?.[1].point ?? drawing.current, MIN_DRAWING_PIXELS / scale)
    : null;
  const displayedShapes = gesture?.type === "move"
    ? moveConnectedShapes(shapes, gesture.ids, { x: gesture.current.x - gesture.start.x, y: gesture.current.y - gesture.start.y })
    : shapes;
  const marquee = gesture?.type === "marquee" ? selectionBounds(gesture.start, gesture.current) : null;
  const selected = new Set(!disabled && tool === "select" ? selectedIds : []);
  const selectedNote = selected.size === 2 ? notes.get(selectedIds[0]) : undefined;
  const resizableNote = selectedNote && selected.has(selectedNote.paper.id) && selected.has(selectedNote.label.id) &&
    !selectedNote.paper.locked && !selectedNote.label.locked && !textPosition ? selectedNote.paper.id : undefined;
  const viewport = viewportBounds(offset, scale, dimensions);
  const paper = pendingNote ?? (textPosition?.id ? notes.get(textPosition.id)?.paper : undefined);
  const draft = paper && textPosition ? { ...paper,
    height: draftHeight ? noteHeight(paper, textPosition.y, draftHeight) : paper.height,
  } : undefined;
  const editorDark = paper ? paper.fillColor === "#624c13" : surface.dark;
  const editorTop = textPosition
    ? Math.max(4, Math.min(offset.y + textPosition.y * scale, dimensions.height - 90)) : 0;
  const visibleShapes = displayedShapes.filter((shape) => shape.id !== textPosition?.id &&
    (exportingPng || selected.has(shape.id) || inViewport(shape, viewport)));


  return (
    <section
      ref={container}
      className={`quadro quadro--${tool}${panning ? " quadro--panning" : ""}`}
      aria-label="Área de desenho"
      data-surface={surface.dark ? "dark" : undefined}
      data-pattern={pattern}
      style={{
        cursor: panning ? "grabbing" : tool === "hand" ? "grab" : tool === "erase" ? getEraserCursor(eraserRadius) : undefined,
        backgroundColor: surface.color,
        backgroundSize: patternSize(pattern, scale),
        backgroundPosition: `${offset.x}px ${offset.y}px`,
      }}
      onPointerDownCapture={(event) => {
        if (disabled || textPosition) return;
        if (event.pointerType === "pen") pen.current = event.pointerId;
        if (event.pointerType === "touch") {
          if (pen.current !== null) {
            event.preventDefault();
            event.stopPropagation();
            return;
          }

          // A área de contato reportada pelo iPad varia: não a use para identificar a palma.
          const bounds = event.currentTarget.getBoundingClientRect();
          touches.current.set(event.pointerId, {
            x: event.clientX - bounds.left,
            y: event.clientY - bounds.top,
          });
          const pair = touchPair(touches.current.values());
          if (pair || suppressTouch.current || (penOnly && tool !== "hand")) {
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.setPointerCapture(event.pointerId);
            if (pair && !suppressTouch.current) {
              pinch.current = startPinch(pair, offset, scale);
              suppressTouch.current = true;
              setGesture(null);
              setGuides({});
              panGesture.current = null;
              touchText.current = null;
              eraseGesture.current = null;
              setPanning(false);
            }
            return;
          }
        }
        if (disabled || gesture || eraseGesture.current || panGesture.current || event.button !== 0) return;
        if (tool !== "hand" && !event.ctrlKey) return;
        if (event.target instanceof Element && event.target.closest(".inline-text-editor")) return;
        // Intercepta o arrasto antes que o canvas inicie um desenho ou mova um elemento.
        event.preventDefault();
        event.stopPropagation();
        panGesture.current = {
          pointerId: event.pointerId,
          start: { x: event.clientX, y: event.clientY },
          origin: offset,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
        setPanning(true);
      }}
      onPointerMoveCapture={(event) => {
        if (!touches.current.has(event.pointerId)) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        touches.current.set(event.pointerId, {
          x: event.clientX - bounds.left,
          y: event.clientY - bounds.top,
        });
        if (!suppressTouch.current) return;
        event.preventDefault();
        event.stopPropagation();
        const start = pinch.current;
        const pair = touchPair(touches.current.values());
        if (!start || !pair) return;
        const view = pinchView(start, pair);
        onViewChange(view.offset, view.zoom / 100);
      }}
      onPointerUpCapture={event => {
        const wasPinching = suppressTouch.current && touches.current.has(event.pointerId);
        releasePointer(event.pointerId);
        if (wasPinching) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        const pending = touchText.current;
        if (pending?.pointerId === event.pointerId) {
          touchText.current = null;
          if (!disabled && !textPosition) beginText(pending.start, pending.hit);
        }
      }}
      onPointerCancelCapture={event => {
        releasePointer(event.pointerId);
        if (touchText.current?.pointerId === event.pointerId) touchText.current = null;
      }}
      onPointerMove={(event) => {
        const pan = panGesture.current;
        if (!pan || event.pointerId !== pan.pointerId) return;
        onViewChange({
          x: pan.origin.x + event.clientX - pan.start.x,
          y: pan.origin.y + event.clientY - pan.start.y,
        });
      }}
      onPointerUp={(event) => {
        stopPan(event.pointerId);
        stopErase(event.pointerId);
      }}
      onPointerCancel={(event) => {
        stopPan(event.pointerId);
        stopErase(event.pointerId);
        if (gesture?.pointerId === event.pointerId) setGesture(null);
      }}
      onLostPointerCapture={(event) => {
        stopPan(event.pointerId);
        stopErase(event.pointerId);
        if (gesture?.pointerId === event.pointerId) setGesture(null);
      }}
    >
      <Stage
        className="board-stage"
        {...dimensions}
        onDblClick={e => { if (!e.evt.button) editText(e.target.findAncestor(".board-shape")?.id()); }}
        onDblTap={e => editText(e.target.findAncestor(".board-shape")?.id())}
        onPointerDown={startGesture}
        onPointerMove={updateGesture}
        onPointerUp={finishGesture}
      >
        <Layer ref={layer} x={offset.x} y={offset.y} scaleX={scale} scaleY={scale}>
          {visibleShapes.map((shape) => (
            <BoardShape
              key={`${shape.id}:${shape.type === "text" && shape.font === "caveat" && caveatReady}`}
              shape={draft?.id === shape.id ? draft : shape}
              onChecklistChange={!shape.locked && !disabled && (tool === "select" || tool === "text") ? checklistChange : undefined}
              selectionMode={tool === "select"}
              dark={shape.type === "text" && notes.has(shape.id)
                ? notes.get(shape.id)?.paper.fillColor === "#624c13" : surface.dark}
              scale={scale}
              showHandles={!shape.locked && selected.size === 1 && selected.has(shape.id)}
              onImageResize={onImageResize}
              onResize={onResize}
              onRotate={onRotate}
              onTextResize={onTextResize}
              onNoteResize={shape.id === resizableNote ? onNoteResize : undefined}
              onArrowBend={onArrowBend}
              onConnectorPreview={(point, fixed) => {
                const snap = point && snapConnectorPoint(point);
                const valid = snap && (!fixed || Math.hypot(snap.point.x - fixed.x, snap.point.y - fixed.y) >= 5);
                setEndpointSnap(valid ? snap : undefined);
                return valid ? snap.point : undefined;
              }}
              onConnectorEnd={(id, end, point) => {
                setEndpointSnap(undefined);
                const snap = snapConnectorPoint(point);
                onConnectorEnd(id, end, snap.point, snap.target);
              }}
            />
          ))}
          {pendingNote && draft && !exportingPng && <BoardShape shape={draft} preview />}
          {preview && <BoardShape shape={preview.type === "rectangle" && drawing?.type === "rectangle" && drawing.diamond
            ? { ...preview, ...drawing.style, diamond: true } : { ...preview, ...drawing?.style }} preview />}
          {snapHighlights.map(({ target, bounds, point }, index) => target && bounds && (
            <Group key={index} name="connector-snap-highlight" listening={false}>
              <Rect
                x={bounds.x - 3 / scale}
                y={bounds.y - 3 / scale}
                width={bounds.width + 6 / scale}
                height={bounds.height + 6 / scale}
                cornerRadius={5 / scale}
                stroke={snapColor}
                strokeWidth={2 / scale}
              />
              <Circle {...point} radius={5 / scale} stroke={snapColor} strokeWidth={2 / scale} fill="#fff" />
            </Group>
          ))}
          {marquee && <Rect {...marquee} fill="#2563eb25" stroke="#2563eb" strokeScaleEnabled={false} listening={false} />}
        </Layer>
      </Stage>
      <Rulers {...dimensions} x={offset.x} y={offset.y} scale={scale} dark={surface.dark} />
      {gesture && guides.x !== undefined && <div style={{position:"absolute",pointerEvents:"none",insetBlock:0,left:offset.x+guides.x*scale,borderLeft:"1px dashed #e44585"}} />}
      {gesture && guides.y !== undefined && <div style={{position:"absolute",pointerEvents:"none",insetInline:0,top:offset.y+guides.y*scale,borderTop:"1px dashed #e44585"}} />}
      {textPosition && (
        <InlineTextEditor
          initialText={recovered?.text ?? textPosition.text ?? ""}
          initialBold={recovered?.bold ?? textPosition.bold}
          onDraft={saveDraft}
          dark={editorDark}
          onNoteHeight={paper ? setDraftHeight : undefined}
          initialMarks={recovered?.marks ?? textPosition.marks ?? []}
          style={{
            left: Math.max(4, Math.min(offset.x + textPosition.x * scale, dimensions.width - (textPosition.width ?? DEFAULT_TEXT_WIDTH) * scale - 8)),
            top: editorTop,
            maxWidth: (dimensions.width - 12) / scale,
            maxHeight: (paper ? Math.max(64, dimensions.height - editorTop - 76) : dimensions.height - 12) / scale,
            overflow: "auto",
            transform: `scale(${scale}) rotate(${textPosition.rotation ?? 0}deg)`,
            transformOrigin: "top left",
            color: editorDark ? "#fff" : textPosition.color,
            fontFamily: FONTS[textPosition.font ?? "system"].stack,
            fontSize: textPosition.fontSize ?? DEFAULT_FONT_SIZE,
            width: textPosition.width ?? DEFAULT_TEXT_WIDTH,
          }}
          onCommit={(text, marks, bold) => {
            closeEditor();
            if (disabled) return;
            const { id, text: initialText, marks: initialMarks, bold: initialBold, ...position } = textPosition;
            if (id) {
              if (text !== initialText || Boolean(bold) !== Boolean(initialBold) ||
                  JSON.stringify(marks) !== JSON.stringify(initialMarks ?? [])) {
                onTextEdit(id, text, marks, bold);
              }
            } else if (text) {
              const item: Shape = { id: crypto.randomUUID(), type: "text", ...position, text, marks, bold };
              if (pendingNote) {
                onAddMany([fitNote(pendingNote, item), { ...item, groupId: pendingNote.groupId }]);
              } else onAdd(item);
            }
          }}
          onCancel={closeEditor}
        />
      )}
    </section>
  );
}
