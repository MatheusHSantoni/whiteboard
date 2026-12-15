import "konva/lib/shapes/Arrow.js";
import "konva/lib/shapes/Text.js";
import "konva/lib/shapes/Circle.js";
import "konva/lib/shapes/Line.js";
import type { Text as KonvaText } from "konva/lib/shapes/Text";
import { useState } from "react";
import { Arrow, Circle, Group, Line, Text } from "react-konva/lib/ReactKonvaCore.js";
import { DEFAULT_DRAWING_COLOR, DEFAULT_FILL, DEFAULT_FONT_SIZE, DEFAULT_TEXT_WIDTH, FONTS, resizeShape, type Point, type Shape } from "../../types/shapes";
import type { ConnectorEndpoint } from "../../utils/connectors";
import BoardImage from "./BoardImage";
import Rectangle from "./Rectangle";
import { textCharacterStyle } from "./textCharacterStyle";
import { toggleChecklistItem } from "../../utils/checklist";

type BoardShapeProps = {
  shape: Shape;
  selectionMode?: boolean;
  showHandles?: boolean;
  dark?: boolean;
  scale?: number;
  preview?: boolean;
  onImageResize?: (id: string, width: number, height: number) => void;
  onResize?: (id: string, point: Point) => void;
  onConnectorPreview?: (point: Point | undefined, fixed?: Point) => Point | undefined;
  onConnectorEnd?: (id: string, endpoint: ConnectorEndpoint, point: Point) => void;
  onArrowBend?: (id: string, bend: Point) => void;
  onChecklistChange?: (id: string, text: string, marks: NonNullable<Extract<Shape, { type: "text" }>["marks"]>) => void;
};

export default function BoardShape({
  shape: savedShape, selectionMode, showHandles, dark, scale = 1, preview, onImageResize, onResize, onArrowBend, onConnectorPreview, onConnectorEnd, onChecklistChange,
}: BoardShapeProps) {
  const [dragSize, setDragSize] = useState<Point>();
  const shape = dragSize ? resizeShape(savedShape, dragSize) : savedShape;
  const stroke = shape.color ?? DEFAULT_DRAWING_COLOR;
  const selectionColor = dark ? "#b9aaff" : "#5b38db";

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
    shape.type === "circle" ? { x: shape.radius, y: 0 } :
    shape.type === "text" ? { x: shape.width ?? DEFAULT_TEXT_WIDTH, y: 4 + (shape.fontSize ?? DEFAULT_FONT_SIZE) / 2 } : null;

  return (
    <Group
      id={shape.id}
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
          fill="#5b38db"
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
          radius={(shape.type === "text" ? 10 : 6) / scale}
          hitStrokeWidth={12 / scale}
          fill="#5b38db"
          stroke="#fff"
          strokeWidth={2 / scale}
          draggable
          onPointerDown={(event) => { event.cancelBubble = true; }}
          onDragMove={(event) => {
            if (isLine) previewEndpoint("end", event.target.position(), { x: 0, y: 0 });
            else setDragSize(event.target.position());
          }}
          onDragEnd={(event) => {
            const point = event.target.position();
            setDragSize(undefined);
            setConnectorDrag(undefined);
            if (savedShape.type === "line" || savedShape.type === "arrow") {
              event.target.position({ x: savedShape.dx, y: savedShape.dy });
              onConnectorEnd?.(savedShape.id, "end", { x: savedShape.x + point.x, y: savedShape.y + point.y });
            } else {
              onResize?.(shape.id, point);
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
}
