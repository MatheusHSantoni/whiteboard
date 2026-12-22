import { align, type Alignment } from "./alignment";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Layer as KonvaLayer } from "konva/lib/Layer";
import type { KonvaEventObject } from "konva/lib/Node";
import { Circle, Group, Layer, Rect, Stage } from "react-konva/lib/ReactKonvaCore.js";
import { expandSelection, isConnector, moveConnectedShapes, type ConnectorEndpoint } from "../../utils/connectors";
import { findMarkedText } from "../../utils/markerAttachment";
import BoardShape from "../Shapes/BoardShape";
import InlineTextEditor from "./InlineTextEditor";
import { expandGroups, inViewport, viewportBounds } from "./viewport";
import { createDrawing, DEFAULT_FONT_SIZE, DEFAULT_TEXT_WIDTH, FONTS, MAX_STROKE_POINTS, type FreehandTool, type TextGeometry, type TextMark, type DrawingTool, type ElementStyle, type Point, type Shape, type Tool } from "../../types/shapes";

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

type WhiteboardProps = {
  viewKey: string;
  exportingPng: boolean;
  layer: RefObject<KonvaLayer | null>;
  tool: Tool;
  drawingStyle?: ElementStyle;
  strokeWidth?: number;
  scale: number;
  surface: { color: string; dark: boolean };
  showGrid: boolean;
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
  onConnectorEnd: (id: string, end: ConnectorEndpoint, point: Point, target?: string) => void;
  onArrowBend: (id: string, bend: Point) => void;
};

function selectionBounds(start: Point, end: Point) {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  };
}

export default function Whiteboard({
  viewKey, exportingPng, onAddMany,
  layer, tool, drawingStyle, strokeWidth, scale, surface, showGrid, onErase, selectedIds, onSelect, shapes, disabled, onAdd, onTextEdit, onMove, onImageResize, onResize, onTextResize, onArrowBend, onConnectorEnd,
}: WhiteboardProps) {
  const container = useRef<HTMLDivElement>(null);
  const offsetKey = viewKey + ":offset";
  const [offset, setOffset] = useState<Point>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(offsetKey) ?? "null");
      if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) return { x: saved.x, y: saved.y };
    } catch { /* Storage can be disabled. */ }
    return { x: 0, y: 0 };
  });
  const [panning, setPanning] = useState(false);
  useEffect(() => {
    if (panning || disabled) return;
    try { localStorage.setItem(offsetKey, JSON.stringify(offset)); } catch { /* Optional view preference. */ }
  }, [offset, offsetKey, panning, disabled]);
  const panGesture = useRef<PanGesture | null>(null);
  const eraseGesture = useRef<EraseGesture | null>(null);
  const eraserRadius = (tool === "erase" ? strokeWidth ?? 16 : 16) / 2;
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [endpointSnap, setEndpointSnap] = useState<ConnectorSnap>();
  const [caveatReady, setCaveatReady] = useState(false);
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [pendingNote, setPendingNote] = useState<Extract<Shape, { type: "rectangle" }> | null>(null);
  const [textPosition, setTextPosition] = useState<(Point & ElementStyle & { id?: string; text?: string; marks?: TextMark[]; width?: number }) | null>(null);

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

  const [alignment, setAlignment] = useState<Alignment>("free");
  const [guides, setGuides] = useState<Partial<Point>>({});
  useEffect(() => {
    function view(e: Event) {
      const { position, mode } = (e as CustomEvent).detail;
      if (position) setOffset(position);
      if (mode) setAlignment(mode);
    }
    window.addEventListener("board-view", view);
    return () => window.removeEventListener("board-view", view);
  }, []);

  function editText(id?: string) {
    if (disabled || tool !== "select" || textPosition) return;
    const shape = shapes.find(item => item.id === selectionTarget(id));
    if (shape?.type !== "text" || shape.locked) return;
    onSelect([shape.id]);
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
    if (!dx && !dy && event.evt.type !== "pointerdown") return;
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
      const id = group?.hasName("freehand-stroke") ? undefined : group?.id();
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

  function startGesture(event: KonvaEventObject<PointerEvent>) {
    if (disabled || tool === "hand" || gesture || eraseGesture.current || textPosition || event.evt.button !== 0) return;
    const pointer = layer.current?.getRelativePointerPosition();
    if (!pointer) return;
    const start = alignment === "grid" && ["rectangle","circle","arrow","line","text"].includes(tool)
      ? align(pointer, alignment, scale, shapes, [], pointer).result : pointer;

    if (tool === "sticky") {
      event.evt.preventDefault();
      const groupId = crypto.randomUUID();
      const x = start.x + 12;
      const y = start.y + 12;
      setPendingNote({ id: crypto.randomUUID(), groupId, type: "rectangle", ...start, width: 220, height: 180,
        fillColor: surface.dark ? "#624c13" : "#fff2a6", color: "#d7b648" });
      setTextPosition({ x, y, width: 196, font: "caveat", fontSize: 24, color: drawingStyle?.color });
      return;
    }

    if (tool === "text") {
      event.evt.preventDefault();
      setTextPosition({ ...start, ...drawingStyle });
      return;
    }

    if (tool === "erase") {
      const point = layer.current?.getStage()?.getPointerPosition();
      if (!point) return;
      const { pointerId, target } = event.evt;
      eraseGesture.current = { historyGroup: Symbol(), pointerId, previous: point, erased: new Set(), refreshHitCanvas: false };
      if (target instanceof Element) target.setPointerCapture(pointerId);
      eraseAlong(event);
      return;
    }

    const pointerId = event.evt.pointerId;
    const base = { pointerId, start, current: start };
    if (tool === "select") {
      const shapeId = selectionTarget(event.target.findAncestor(".board-shape")?.id());
      if (!shapeId) {
        onSelect([]);
        setGesture({ ...base, type: "marquee" });
      } else if (event.evt.shiftKey || event.evt.metaKey) {
        const group = new Set(expandGroups(shapes, [shapeId]));
        onSelect(selectedIds.includes(shapeId)
          ? selectedIds.filter((id) => !group.has(id))
          : [...new Set([...selectedIds, ...group])]);
        return;
      } else {
<<<<<<< HEAD
        const ids = expandGroups(shapes, selectedIds.includes(shapeId) ? selectedIds : [shapeId]);
        onSelect(ids);
=======
        const selection = expandSelection(shapes, selectedIds.includes(shapeId) ? selectedIds : [shapeId]);
        onSelect(selection);
        const ids = selection.filter(id => !shapes.find(s => s.id === id)?.locked);
        if (!ids.length) return;
>>>>>>> origin/main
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
    setGesture((active) => {
      if (!active || active.pointerId !== event.evt.pointerId) return active;
      if (!("points" in active)) return { ...active, current, snaps };
      const points = addStrokePoint(active, current);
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
      const delta = { x: current.x - gesture.start.x, y: current.y - gesture.start.y };
      if (delta.x || delta.y) onMove(gesture.ids, delta);
      else onSelect(expandGroups(shapes, [gesture.clickedId]));
      return;
    }

    if (gesture.type === "marquee") {
      const canvasLayer = layer.current;
      const area = selectionBounds(gesture.start, current);
      if (!canvasLayer || !area.width || !area.height) return;

      const ids = canvasLayer.find(".board-shape").filter((node) => {
        const bounds = node.getClientRect({ relativeTo: canvasLayer });
        return bounds.x < area.x + area.width && bounds.x + bounds.width > area.x &&
          bounds.y < area.y + area.height && bounds.y + bounds.height > area.y;
      }).map((node) => node.id());
      onSelect(expandGroups(shapes, ids));
      return;
    }

    if ("points" in gesture) {
      const stroke = makeStroke(gesture, crypto.randomUUID(), addStrokePoint(gesture, current));
      const canvasLayer = layer.current;
      const textTarget = stroke.type === "marker" && canvasLayer ? findMarkedText(canvasLayer, stroke) : undefined;
      onAdd(textTarget && stroke.type === "marker" ? { ...stroke, textTarget } : stroke);
      return;
    }

    const shape = createDrawing(crypto.randomUUID(), gesture.type, gesture.start, current);
    if (!shape) return;
    if (!isConnector(shape)) {
      onAdd(shape.type === "rectangle" && gesture.diamond
        ? { ...shape, ...gesture.style, diamond: true }
        : { ...shape, ...gesture.style });
      return;
    }
    const [start, end] = connectorSnaps(gesture.start, current) ?? [];
    const snapped = start && end && createDrawing(shape.id, shape.type, start.point, end.point);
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
        drawingSnaps?.[1].point ?? drawing.current)
    : null;
  const displayedShapes = gesture?.type === "move"
    ? moveConnectedShapes(shapes, gesture.ids, { x: gesture.current.x - gesture.start.x, y: gesture.current.y - gesture.start.y })
    : shapes;
  const marquee = gesture?.type === "marquee" ? selectionBounds(gesture.start, gesture.current) : null;
  const selected = new Set(!disabled && tool === "select" ? selectedIds : []);
  const viewport = viewportBounds(offset, scale, dimensions);
  const visibleShapes = displayedShapes.filter((shape) => shape.id !== textPosition?.id &&
    (exportingPng || selected.has(shape.id) || inViewport(shape, viewport)));

  function editText(event: KonvaEventObject<Event>) {
    if (disabled || tool !== "select" || textPosition || ("button" in event.evt && event.evt.button !== 0)) return;
    const id = selectionTarget(event.target.findAncestor(".board-shape")?.id());
    const shape = shapes.find((item) => item.id === id);
    if (shape?.type !== "text") return;
    const { id: textId, x, y, color, font, fontSize, bold, width } = shape;
    onSelect(expandGroups(shapes, [textId]));
    setTextPosition({ id: textId, x, y, color, font, fontSize, bold, width, text: shape.text, marks: shape.marks });
  }

  return (
    <section
      ref={container}
      className={`quadro quadro--${tool}${panning ? " quadro--panning" : ""}`}
      aria-label="Área de desenho"
      data-surface={surface.dark ? "dark" : undefined}
      data-grid={showGrid ? undefined : "hidden"}
      style={{
        cursor: panning ? "grabbing" : tool === "hand" ? "grab" : tool === "erase" ? getEraserCursor(eraserRadius) : undefined,
        backgroundColor: surface.color,
        backgroundSize: `${20 * scale}px ${20 * scale}px`,
        backgroundPosition: `${offset.x}px ${offset.y}px`,
      }}
      onPointerDownCapture={(event) => {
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
      onPointerMove={(event) => {
        const pan = panGesture.current;
        if (!pan || event.pointerId !== pan.pointerId) return;
        setOffset({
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
<<<<<<< HEAD
        onDblClick={editText}
        onDblTap={editText}
=======
        onDblClick={e => { if (!e.evt.button) editText(e.target.findAncestor(".board-shape")?.id()); }}
        onDblTap={e => editText(e.target.findAncestor(".board-shape")?.id())}
>>>>>>> origin/main
        onPointerDown={startGesture}
        onPointerMove={updateGesture}
        onPointerUp={finishGesture}
      >
        <Layer ref={layer} x={offset.x} y={offset.y} scaleX={scale} scaleY={scale}>
          {visibleShapes.map((shape) => (
            <BoardShape
              key={`${shape.id}:${shape.type === "text" && shape.font === "caveat" && caveatReady}`}
              shape={shape}
              onChecklistChange={!shape.locked && !disabled && (tool === "select" || tool === "text") ? onTextEdit : undefined}
              selectionMode={tool === "select"}
              dark={surface.dark}
              scale={scale}
              showHandles={!shape.locked && selected.size === 1 && selected.has(shape.id)}
              onImageResize={onImageResize}
              onResize={onResize}
              onTextResize={onTextResize}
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
          {pendingNote && !exportingPng && <BoardShape shape={pendingNote} preview />}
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
      {gesture && guides.x !== undefined && <div style={{position:"absolute",pointerEvents:"none",insetBlock:0,left:offset.x+guides.x*scale,borderLeft:"1px dashed #e44585"}} />}
      {gesture && guides.y !== undefined && <div style={{position:"absolute",pointerEvents:"none",insetInline:0,top:offset.y+guides.y*scale,borderTop:"1px dashed #e44585"}} />}
      {textPosition && (
        <InlineTextEditor
          initialText={textPosition.text ?? ""}
          initialBold={textPosition.bold}
          dark={surface.dark}
          initialMarks={textPosition.marks ?? []}
          style={{
            left: Math.max(4, Math.min(offset.x + textPosition.x * scale, dimensions.width - (textPosition.width ?? DEFAULT_TEXT_WIDTH) * scale - 8)),
            top: Math.max(4, Math.min(offset.y + textPosition.y * scale, dimensions.height - 90)),
            maxWidth: (dimensions.width - 12) / scale, maxHeight: (dimensions.height - 12) / scale, overflow: 'auto',
            transform: `scale(${scale})`,
            transformOrigin: "top left",
            color: surface.dark ? "#fff" : textPosition.color,
            fontFamily: FONTS[textPosition.font ?? "system"].stack,
            fontSize: textPosition.fontSize ?? DEFAULT_FONT_SIZE,
            width: textPosition.width ?? DEFAULT_TEXT_WIDTH,
          }}
          onCommit={(text, marks, bold) => {
            setTextPosition(null);
            setPendingNote(null);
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
                const height = Math.ceil((container.current?.querySelector(".inline-text-editor")?.getBoundingClientRect().height ?? 0) / scale);
                onAddMany([{ ...pendingNote, height: Math.max(180, height + 24) }, { ...item, groupId: pendingNote.groupId }]);
              } else onAdd(item);
            }
          }}
          onCancel={() => { setPendingNote(null); setTextPosition(null); }}
        />
      )}
    </section>
  );
}
