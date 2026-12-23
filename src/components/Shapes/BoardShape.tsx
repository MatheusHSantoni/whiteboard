import "konva/lib/shapes/Arrow.js";
import "konva/lib/shapes/Text.js";
import "konva/lib/shapes/Circle.js";
import "konva/lib/shapes/Line.js";
import "konva/lib/shapes/Rect.js";
import type { Text as KonvaText } from "konva/lib/shapes/Text";
import { memo, useLayoutEffect, useRef, useState } from "react";
import { Arrow, Circle, Group, Line, Rect, Text } from "react-konva/lib/ReactKonvaCore.js";
import {
  DEFAULT_DRAWING_COLOR, DEFAULT_FILL, DEFAULT_FONT_SIZE, DEFAULT_TEXT_WIDTH, FONTS,
  resizeShape, resizeText, type Point, type Shape, type TextGeometry, type TextResizeHandle,
} from "../../types/shapes";
import type { ConnectorEndpoint } from "../../utils/connectors";
import BoardImage from "./BoardImage";
import Rectangle from "./Rectangle";
import { textCharacterStyle } from "./textCharacterStyle";
import { toggleChecklistItem } from "../../utils/checklist";

const textHandles = ["top-left", "top-right", "bottom-left", "bottom-right", "left", "right"] as const;
const noteHandles = ["top-left", "top", "top-right", "right", "bottom-right", "bottom", "bottom-left", "left"] as const;
type NoteHandle = typeof noteHandles[number];
export type NoteFrame = Point & { width: number; height: number };
const MIN_NOTE_WIDTH = 100, MIN_NOTE_HEIGHT = 96;

// Redimensiona pelo lado puxado, mantendo fixo o lado oposto, no eixo da nota girada.
function resizeNoteFrame(frame: NoteFrame & { rotation?: number }, handle: NoteHandle, delta: Point): NoteFrame {
  const radians = (frame.rotation ?? 0) * Math.PI / 180;
  const cos = Math.cos(radians), sin = Math.sin(radians);
  const dx = delta.x * cos + delta.y * sin, dy = delta.y * cos - delta.x * sin;
  let width = frame.width, height = frame.height, lx = 0, ly = 0;
  if (handle.includes("right")) width = Math.max(MIN_NOTE_WIDTH, frame.width + dx);
  if (handle.includes("left")) { width = Math.max(MIN_NOTE_WIDTH, frame.width - dx); lx = frame.width - width; }
  if (handle.includes("bottom")) height = Math.max(MIN_NOTE_HEIGHT, frame.height + dy);
  if (handle.includes("top")) { height = Math.max(MIN_NOTE_HEIGHT, frame.height - dy); ly = frame.height - height; }
  return {
    x: Math.round(frame.x + lx * cos - ly * sin), y: Math.round(frame.y + lx * sin + ly * cos),
    width: Math.round(width), height: Math.round(height),
  };
}

type TextResizeGesture = {
  shape: Extract<Shape, { type: "text" }>;
  handle: TextResizeHandle;
  origin: Point;
  height: number;
};

type BoardShapeProps = {
  shape: Shape;
  selectionMode?: boolean;
  showHandles?: boolean;
  dark?: boolean;
  scale?: number;
  preview?: boolean;
  onImageResize?: (id: string, width: number, height: number) => void;
  onResize?: (id: string, point: Point) => void;
  onRotate?: (id: string, degrees: number) => void;
  onTextResize?: (id: string, geometry: TextGeometry) => void;
  /** Presente só no papel da nota adesiva selecionada: mostra as alças de tamanho. */
  onNoteResize?: (id: string, frame: NoteFrame) => void;
  onConnectorPreview?: (point: Point | undefined, fixed?: Point) => Point | undefined;
  onConnectorEnd?: (id: string, endpoint: ConnectorEndpoint, point: Point) => void;
  onArrowBend?: (id: string, bend: Point) => void;
  onChecklistChange?: (id: string, text: string, marks: NonNullable<Extract<Shape, { type: "text" }>["marks"]>) => void;
};

function BoardShape({
  shape: savedShape, selectionMode, showHandles, dark, scale = 1, preview, onImageResize, onResize, onRotate,
  onTextResize, onNoteResize, onArrowBend, onConnectorPreview, onConnectorEnd, onChecklistChange,
}: BoardShapeProps) {
  const [dragNote, setDragNote] = useState<NoteFrame>();
  const noteGesture = useRef<{ handle: NoteHandle; origin: Point } | null>(null);
  const [dragSize, setDragSize] = useState<Point>();
  const [angle, setAngle] = useState<number>();
  function resizePointFor(point: Point, proportional: boolean) {
    if (!proportional || savedShape.type !== "rectangle") return point;
    const { width, height } = savedShape;
    const ratio = Math.max(5 / Math.min(width,height), (point.x*width + point.y*height)/(width*width+height*height));
    return { x: width*ratio, y: height*ratio };
  }
  const [dragText, setDragText] = useState<TextGeometry>();
  const textNode = useRef<KonvaText>(null);
  const textGesture = useRef<TextResizeGesture | null>(null);
  const [textHeight, setTextHeight] = useState(0);
  const shape = savedShape.type === "text" && dragText ? { ...savedShape, ...dragText } :
    savedShape.type === "rectangle" && dragNote ? { ...savedShape, ...dragNote } :
    dragSize ? resizeShape(savedShape, dragSize) : savedShape;
  const stroke = shape.color ?? (dark ? "#dae5f5" : DEFAULT_DRAWING_COLOR);
  const selectionColor = dark ? "#b9aaff" : "#2563eb";

  useLayoutEffect(() => {
    if (showHandles && textNode.current) setTextHeight(textNode.current.height());
  }, [showHandles, savedShape, dragText]);

  function getTextResizeGeometry(point: Point | null | undefined) {
    const gesture = textGesture.current;
    if (!gesture || !point) return;
    const { shape, handle, origin, height } = gesture;
    const radians = (shape.rotation ?? 0) * Math.PI / 180;
    const cos = Math.cos(radians), sin = Math.sin(radians);
    const dx = point.x-origin.x, dy = point.y-origin.y;
    const geometry = resizeText(shape, handle, { x:dx*cos+dy*sin, y:dy*cos-dx*sin }, height);
    const localX = geometry.x-shape.x, localY = geometry.y-shape.y;
    return { ...geometry, x:shape.x+localX*cos-localY*sin, y:shape.y+localX*sin+localY*cos };
  }

  const [dragBend, setDragBend] = useState<Point>();
  const [connectorDrag, setConnectorDrag] = useState<{ endpoint: ConnectorEndpoint; point?: Point }>();
  const isLine = shape.type === "arrow" || shape.type === "line";
  const start = connectorDrag?.endpoint === "start" && connectorDrag.point || { x: 0, y: 0 };
  const end = isLine ? (connectorDrag?.endpoint === "end" && connectorDrag.point || { x: shape.dx, y: shape.dy }) : null;
  const curve = dragBend ?? (isLine ? shape.bend : undefined);
  const bend = end ? curve ?? { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 } : null;

  function previewEndpoint(endpoint: ConnectorEndpoint, raw: Point, fixed: Point) {
    const point = onConnectorPreview?.(
      { x: shape.x + raw.x, y: shape.y + raw.y },
      { x: shape.x + fixed.x, y: shape.y + fixed.y },
    );
    setConnectorDrag({ endpoint, point: point && { x: point.x - shape.x, y: point.y - shape.y } });
  }

  const resizePoint = isLine ? { x: shape.dx, y: shape.dy } :
    shape.type === "rectangle" ? { x: shape.width, y: shape.height } :
    shape.type === "square" ? { x: shape.size, y: shape.size } :
    shape.type === "circle" ? { x: shape.radius, y: 0 } : null;

  const artwork = (
    <Group
      id={shape.id} rotation={angle ?? shape.rotation}
      name={shape.type === "pencil" || shape.type === "marker" ? "board-shape freehand-stroke" : "board-shape"}
      x={shape.x}
      y={shape.y}
      opacity={preview ? 0.65 : 1}
      listening={!preview}
    >
      {(shape.type === "square" || shape.type === "rectangle") && (
        <Rectangle shape={shape} stroke={stroke} selectionMode={selectionMode} />
      )}
      {shape.type === "circle" && (
        <Circle
          radius={shape.radius}
          dash={shape.dashed ? [9,6] : []}
          fill={shape.noFill ? "transparent" : shape.fillColor ?? DEFAULT_FILL}
          fillEnabled={!shape.noFill || selectionMode}
          stroke={stroke}
          strokeWidth={2}
        />
      )}
      {shape.type === "image" && (
        <BoardImage shape={shape} selected={showHandles} onResize={onImageResize} />
      )}
      {isLine && end && (
        <Arrow
          points={curve ? [start.x, start.y, curve.x, curve.y, end.x, end.y] : [start.x, start.y, end.x, end.y]}
          tension={curve ? 0.45 : 0}
          pointerAtEnding={shape.type === "arrow"}
          pointerAtBeginning={shape.type === "arrow" && shape.arrowStyle === "both"}
          dash={shape.dashed ? [10,7] : []}
          fillEnabled={shape.arrowStyle !== "open"}
          stroke={stroke}
          fill={stroke}
          strokeWidth={3}
          hitStrokeWidth={selectionMode ? 28 : 16}
          lineCap="round"
          lineJoin="round"
        />
      )}
      {showHandles && bend && (
        <Circle
          {...bend}
          radius={6 / scale}
          fill="#fff"
          stroke={selectionColor}
          strokeWidth={2 / scale}
          draggable
          onPointerDown={(event) => { event.cancelBubble = true; }}
          onDragMove={(event) => setDragBend(event.target.position())}
          onDragEnd={(event) => {
            onArrowBend?.(shape.id, event.target.position());
            setDragBend(undefined);
          }}
        />
      )}
      {showHandles && isLine && (["start", "end"] as const).map((endpoint) => {
        const target = endpoint === "start" ? shape.startTarget : shape.endTarget;
        if (!target || connectorDrag?.endpoint === endpoint) return null;
        const point = endpoint === "start" ? { x: 0, y: 0 } : { x: shape.dx, y: shape.dy };
        return (
          <Circle key={endpoint} name="connected-endpoint" {...point} radius={9 / scale}
            stroke={selectionColor} strokeWidth={2 / scale} listening={false} />
        );
      })}
      {showHandles && isLine && (
        <Circle
          x={0}
          y={0}
          radius={6 / scale}
          hitStrokeWidth={12 / scale}
          fill="#2563eb"
          stroke="#fff"
          strokeWidth={2 / scale}
          draggable
          onPointerDown={(event) => { event.cancelBubble = true; }}
          onDragMove={(event) => previewEndpoint("start", event.target.position(), { x: shape.dx, y: shape.dy })}
          onDragEnd={(event) => {
            const { x, y } = event.target.position();
            event.target.position({ x: 0, y: 0 });
            setConnectorDrag(undefined);
            onConnectorEnd?.(shape.id, "start", { x: shape.x + x, y: shape.y + y });
          }}
        />
      )}
      {showHandles && resizePoint && (
        <Circle
          {...resizePoint}
          radius={6 / scale}
          hitStrokeWidth={12 / scale}
          fill="#2563eb"
          stroke="#fff"
          strokeWidth={2 / scale}
          draggable
          onPointerDown={(event) => { event.cancelBubble = true; }}
          onDragMove={(event) => {
            if (isLine) previewEndpoint("end", event.target.position(), { x: 0, y: 0 });
            else setDragSize(resizePointFor(event.target.position(), !!event.evt.shiftKey));
          }}
          onDragEnd={(event) => {
            const point = event.target.position();
            setDragSize(undefined);
            setConnectorDrag(undefined);
            if (savedShape.type === "line" || savedShape.type === "arrow") {
              event.target.position({ x: savedShape.dx, y: savedShape.dy });
              onConnectorEnd?.(savedShape.id, "end", { x: savedShape.x + point.x, y: savedShape.y + point.y });
            } else {
              onResize?.(shape.id, resizePointFor(point, !!event.evt.shiftKey));
            }
          }}
        />
      )}
      {(shape.type === "pencil" || shape.type === "marker") && (
        shape.points.length === 2 ? (
          <Circle
            radius={shape.strokeWidth / 2}
            fill={stroke}
            opacity={shape.type === "marker" ? 0.42 : 1}
          />
        ) : (
          <Line
            points={shape.points}
            stroke={stroke}
            strokeWidth={shape.strokeWidth}
            hitStrokeWidth={Math.max(12, shape.strokeWidth)}
            opacity={shape.type === "marker" ? 0.42 : 1}
            lineCap={shape.type === "marker" ? "butt" : "round"}
            lineJoin="round"
          />
        )
      )}
      {shape.type === "text" && (
        <Text
          ref={textNode}
          text={shape.text}
          charRenderFunc={shape.marks?.length || /^☑ /m.test(shape.text) ? textCharacterStyle(shape, dark) : undefined}
          onPointerDown={(event) => {
            if (!onChecklistChange || event.evt.button !== 0 ||
                event.evt.ctrlKey || event.evt.shiftKey || event.evt.metaKey) return;
            const node = event.currentTarget as KonvaText;
            const point = node.getRelativePointerPosition();
            if (!point || point.x < 0 || point.x > node.padding() * 2 + node.measureSize("☑").width) return;
            const row = Math.floor((point.y - node.padding()) / (node.lineHeight() * node.fontSize()));
            if (row < 0 || row >= node.textArr.length) return;
            // Uma tarefa pode ocupar várias linhas visuais, mas só a primeira tem caixa.
            const precedingRows = node.textArr.slice(0, row);
            if (row > 0 && !precedingRows.at(-1)?.lastInParagraph) return;
            const line = precedingRows.filter(({ lastInParagraph }) => lastInParagraph).length;
            const text = toggleChecklistItem(shape.text, line);
            if (text === shape.text) return;
            event.cancelBubble = true;
            onChecklistChange(shape.id, text, shape.marks ?? []);
          }}
          width={shape.width ?? DEFAULT_TEXT_WIDTH}
          padding={4}
          fontSize={shape.fontSize ?? DEFAULT_FONT_SIZE}
          fontStyle={shape.bold ? "bold" : "normal"}
          fontFamily={FONTS[shape.font ?? "system"].stack}
          fill={dark ? "#fff" : stroke}
        />
      )}
    </Group>
  );

  return (
    <>
      {artwork}
      {showHandles && onRotate && !isLine && (
        <Group x={shape.x} y={shape.y} rotation={angle ?? shape.rotation}>
          <Line points={[0,0,0,-30/scale]} stroke={selectionColor} strokeWidth={1/scale} listening={false} />
          <Circle name="rotate-handle" x={0} y={-30/scale} radius={6/scale} hitStrokeWidth={12/scale}
            stroke={selectionColor} strokeWidth={2/scale} fill="#fff" draggable
            onPointerDown={event => { event.cancelBubble=true; }}
            onDragMove={event => {
              const pointer = event.target.getLayer()?.getRelativePointerPosition();
              if (!pointer) return;
              const raw = Math.atan2(pointer.y-shape.y,pointer.x-shape.x)*180/Math.PI+90;
              setAngle(((event.evt.shiftKey ? Math.round(raw/15)*15 : Math.round(raw)) + 360)%360);
              event.target.position({x:0, y:-30/scale});
            }}
            onDragEnd={event => {
              event.target.position({x:0,y:-30/scale});
              if (angle !== undefined && event.evt.type !== "touchcancel") onRotate(shape.id,angle);
              setAngle(undefined);
            }}
          />
        </Group>
      )}
      {onNoteResize && savedShape.type === "rectangle" && shape.type === "rectangle" && (
        <Group x={shape.x} y={shape.y} rotation={angle ?? shape.rotation}>
          {noteHandles.map((handle) => {
            const vertical = handle === "left" || handle === "right";
            const horizontal = handle === "top" || handle === "bottom";
            const width = (vertical ? 8 : horizontal ? 18 : 10) / scale;
            const height = (vertical ? 18 : horizontal ? 8 : 10) / scale;
            const hit = 22 / scale;
            const frameOf = (point: Point | null | undefined) => {
              const gesture = noteGesture.current;
              if (!gesture || !point) return;
              return resizeNoteFrame(savedShape, gesture.handle,
                { x: point.x - gesture.origin.x, y: point.y - gesture.origin.y });
            };
            return (
              <Rect
                key={handle}
                name={`note-resize-${handle}`}
                x={handle.includes("left") ? 0 : handle.includes("right") ? shape.width : shape.width / 2}
                y={handle.includes("top") ? 0 : handle.includes("bottom") ? shape.height : shape.height / 2}
                width={width}
                height={height}
                offsetX={width / 2}
                offsetY={height / 2}
                cornerRadius={(vertical || horizontal ? 4 : 2) / scale}
                fill={selectionColor}
                stroke={dark ? "#33244e" : "#fff"}
                strokeWidth={2 / scale}
                hitStrokeWidth={0}
                hitFunc={(context, node) => {
                  context.beginPath();
                  context.rect((width - Math.max(hit, width)) / 2, (height - Math.max(hit, height)) / 2,
                    Math.max(hit, width), Math.max(hit, height));
                  context.closePath();
                  context.fillStrokeShape(node);
                }}
                draggable
                dragBoundFunc={function () { return this.getAbsolutePosition(); }}
                onMouseEnter={(event) => {
                  const container = event.target.getStage()?.container();
                  if (container) container.style.cursor = vertical ? "ew-resize" : horizontal ? "ns-resize"
                    : handle === "top-left" || handle === "bottom-right" ? "nwse-resize" : "nesw-resize";
                }}
                onMouseLeave={(event) => {
                  const container = event.target.getStage()?.container();
                  if (container) container.style.cursor = "";
                }}
                onPointerDown={(event) => {
                  event.cancelBubble = true;
                  const origin = event.target.getLayer()?.getRelativePointerPosition();
                  noteGesture.current = origin && event.evt.button === 0 ? { handle, origin } : null;
                }}
                onPointerCancel={() => {
                  noteGesture.current = null;
                  setDragNote(undefined);
                }}
                onDragMove={(event) => setDragNote(frameOf(event.target.getLayer()?.getRelativePointerPosition()))}
                onDragEnd={(event) => {
                  const frame = frameOf(event.target.getLayer()?.getRelativePointerPosition());
                  noteGesture.current = null;
                  setDragNote(undefined);
                  if (frame && event.evt.type !== "touchcancel") onNoteResize(savedShape.id, frame);
                }}
              />
            );
          })}
        </Group>
      )}
      {showHandles && onTextResize && savedShape.type === "text" && shape.type === "text" && textHeight > 0 && (
        <Group x={shape.x} y={shape.y} rotation={angle ?? shape.rotation}>
          {textHandles.map((handle) => {
            const side = handle === "left" || handle === "right";
            const width = (side ? 8 : 10) / scale;
            const height = (side ? 16 : 10) / scale;
            const hitWidth = (side ? 32 : 20) / scale;
            const hitHeight = Math.min((side ? 18 : 20) / scale, textHeight / 2);
            const hitOffset = side ? (handle === "left" ? -8 : 8) / scale : 0;
            return (
              <Rect
                key={handle}
                name={`text-resize-${handle}`}
                x={handle.endsWith("left") ? 0 : shape.width ?? DEFAULT_TEXT_WIDTH}
                y={side ? textHeight / 2 : handle.startsWith("top") ? 0 : textHeight}
                width={width}
                height={height}
                offsetX={width / 2}
                offsetY={height / 2}
                cornerRadius={(side ? 4 : 2) / scale}
                fill={selectionColor}
                stroke={dark ? "#33244e" : "#fff"}
                strokeWidth={2 / scale}
                hitStrokeWidth={0}
                hitFunc={(context, node) => {
                  context.beginPath();
                  context.rect((width - hitWidth) / 2 + hitOffset, (height - hitHeight) / 2, hitWidth, hitHeight);
                  context.closePath();
                  context.fillStrokeShape(node);
                }}
                draggable
                // A prévia posiciona a alça e o Konva conduz o gesto.
                dragBoundFunc={function () { return this.getAbsolutePosition(); }}
                onPointerDown={(event) => {
                  event.cancelBubble = true;
                  const origin = event.target.getLayer()?.getRelativePointerPosition();
                  textGesture.current = origin && event.evt.button === 0
                    ? { shape: savedShape, handle, origin, height: textHeight }
                    : null;
                }}
                onPointerCancel={() => {
                  textGesture.current = null;
                  setDragText(undefined);
                }}
                onDragMove={(event) => {
                  setDragText(getTextResizeGeometry(event.target.getLayer()?.getRelativePointerPosition()));
                }}
                onDragEnd={(event) => {
                  const geometry = getTextResizeGeometry(event.target.getLayer()?.getRelativePointerPosition());
                  textGesture.current = null;
                  setDragText(undefined);
                  if (geometry && event.evt.type !== "touchcancel") onTextResize(savedShape.id, geometry);
                }}
              />
            );
          })}
        </Group>
      )}
    </>
  );
}

// Os callbacks de edição são estáveis ou só usados com alças; por isso não entram na comparação.
// Elementos com alças sempre renderizam para acompanhar os gestos de redimensionamento.
export default memo(BoardShape, (a,b) =>
  a.shape === b.shape && !a.showHandles && !b.showHandles && !a.onNoteResize && !b.onNoteResize && !a.onChecklistChange === !b.onChecklistChange &&
  a.selectionMode === b.selectionMode && a.preview === b.preview && a.dark === b.dark && a.scale === b.scale);
