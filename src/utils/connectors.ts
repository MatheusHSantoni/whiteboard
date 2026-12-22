import { DEFAULT_FONT_SIZE, DEFAULT_TEXT_WIDTH, type Connector, type Point, type Shape } from "../types/shapes.ts";

export type ConnectorEndpoint = "start" | "end";

export function isConnector(shape: Shape): shape is Connector {
  return shape.type === "line" || shape.type === "arrow";
}

export function setConnectorPoints(shape: Connector, start: Point, end: Point): Connector {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  return {
    ...shape,
    x: start.x,
    y: start.y,
    // Pontas ligadas podem se sobrepor quando um alvo é movido.
    dx: dx === 0 && dy === 0 ? 0.001 : dx,
    dy,
    bend: shape.bend && {
      x: shape.bend.x + shape.x - start.x,
      y: shape.bend.y + shape.y - start.y,
    },
  };
}

export function updateShapeTargets(shape: Shape, replace: (id: string) => string | undefined): Shape {
  if (shape.type === "marker" && shape.textTarget) {
    const textTarget = replace(shape.textTarget);
    return textTarget === shape.textTarget ? shape : { ...shape, textTarget };
  }
  if (!isConnector(shape)) return shape;
  const startTarget = shape.startTarget && replace(shape.startTarget);
  const endTarget = shape.endTarget && replace(shape.endTarget);
  if (startTarget === shape.startTarget && endTarget === shape.endTarget) return shape;
  return { ...shape, startTarget, endTarget };
}

function attachmentSize(shape: Shape) {
  if (shape.type === "circle") return { width: shape.radius, height: shape.radius };
  if (shape.type === "square") return { width: shape.size, height: shape.size };
  if (shape.type === "text") {
    // A altura real depende das quebras de linha calculadas pelo Konva.
    return { width: shape.width ?? DEFAULT_TEXT_WIDTH, height: shape.fontSize ?? DEFAULT_FONT_SIZE };
  }
  if ("width" in shape && "height" in shape) return { width: shape.width, height: shape.height };
}

export function resizeConnectedShape(shapes: Shape[], id: string, update: (shape: Shape) => Shape): Shape[] {
  const before = shapes.find((shape) => shape.id === id);
  if (!before) return shapes;
  const after = update(before);
  if (before === after) return shapes;
  const oldSize = attachmentSize(before);
  const newSize = attachmentSize(after);
  if (!oldSize || !newSize || (oldSize.width === newSize.width && oldSize.height === newSize.height &&
      before.x === after.x && before.y === after.y)) {
    return shapes.map((shape) => shape === before ? after : shape);
  }

  // Conserva a posição proporcional e o pequeno deslocamento externo da borda.
  const minimum = before.type === "circle" ? -1 : 0;
  const anchor = (value: number) => Math.max(minimum, Math.min(1, value));
  const adjust = (point: Point): Point => {
    const x = point.x - before.x;
    const y = point.y - before.y;
    return {
      x: after.x + x + anchor(x / oldSize.width) * (newSize.width - oldSize.width),
      y: after.y + (before.type === "text" ? y * newSize.height / oldSize.height :
        y + anchor(y / oldSize.height) * (newSize.height - oldSize.height)),
    };
  };

  return shapes.map((shape) => {
    if (shape === before) return after;
    if (!isConnector(shape) || (shape.startTarget !== id && shape.endTarget !== id)) return shape;
    const end = { x: shape.x + shape.dx, y: shape.y + shape.dy };
    return setConnectorPoints(shape, shape.startTarget === id ? adjust(shape) : shape,
      shape.endTarget === id ? adjust(end) : end);
  });
}

export function moveConnectedShapes(shapes: Shape[], ids: string[], delta: Point): Shape[] {
  const moving = new Set(ids);
  const targets = new Set(shapes.filter((shape) => !isConnector(shape)).map(({ id }) => id));
  const movingTexts = new Set(shapes.filter((shape) => shape.type === "text" && moving.has(shape.id)).map(({ id }) => id));
  const follows = (owner: string, target?: string) =>
    moving.has(target && targets.has(target) ? target : owner);

  return shapes.map((shape) => {
    if (!isConnector(shape)) {
      const followsText = shape.type === "marker" && shape.textTarget && movingTexts.has(shape.textTarget);
      return moving.has(shape.id) || followsText ? { ...shape, x: shape.x + delta.x, y: shape.y + delta.y } : shape;
    }
    const moveStart = follows(shape.id, shape.startTarget);
    const moveEnd = follows(shape.id, shape.endTarget);
    if (!moveStart && !moveEnd) return shape;
    if (moveStart && moveEnd) return { ...shape, x: shape.x + delta.x, y: shape.y + delta.y };
    return setConnectorPoints(shape, {
      x: shape.x + (moveStart ? delta.x : 0),
      y: shape.y + (moveStart ? delta.y : 0),
    }, {
      x: shape.x + shape.dx + (moveEnd ? delta.x : 0),
      y: shape.y + shape.dy + (moveEnd ? delta.y : 0),
    });
  });
}
