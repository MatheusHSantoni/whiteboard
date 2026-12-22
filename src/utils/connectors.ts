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
  const moving = new Set(expandSelection(shapes, ids));
  for (const shape of shapes) if (shape.locked) moving.delete(shape.id);
  const targets = new Set(shapes.filter((shape) => !isConnector(shape)).map(({ id }) => id));
  const movingTexts = new Set(shapes.filter((shape) => shape.type === "text" && moving.has(shape.id)).map(({ id }) => id));
  const follows = (owner: string, target?: string) =>
    moving.has(target && targets.has(target) ? target : owner);

  return shapes.map((shape) => {
    if (shape.locked) return shape;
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

export function expandSelection(shapes: Shape[], ids: string[]): string[] {
  if (!ids.length) return ids;
  const selected = new Set(ids);
  const groups = new Set<string>();
  for (const shape of shapes) {
    if (shape.groupId && selected.has(shape.id)) groups.add(shape.groupId);
  }
  if (!groups.size) return ids;
  return shapes.filter(s => selected.has(s.id) || (s.groupId && groups.has(s.groupId))).map(s => s.id);
}

function dimensions(shape: Shape) {
  switch (shape.type) {
    case "square": return [shape.size, shape.size];
    case "circle": return [shape.radius, shape.radius];
    case "rectangle": case "image": return [shape.width, shape.height];
    case "text": return [shape.width ?? 280, shape.fontSize ?? 20];
    default: return [1, 1];
  }
}

function rotate(point: Point, degrees: number) {
  const radians = degrees * Math.PI / 180;
  const c = Math.cos(radians), s = Math.sin(radians);
  return { x: c * point.x - s * point.y, y: s * point.x + c * point.y };
}

// Preserve each endpoint in the local coordinates of its target.
export function transformTarget(shapes: Shape[], id: string, update: (shape: Shape) => Shape) {
  const before = shapes.find(shape => shape.id === id);
  if (!before || before.locked) return shapes;
  const after = update(before);
  const [w, h] = dimensions(before);
  const [width, height] = dimensions(after);
  const anchor = (point: Point) => {
    const local = rotate({ x: point.x - before.x, y: point.y - before.y }, -(before.rotation ?? 0));
    const scaled = rotate({ x: local.x * width / w, y: local.y * height / h }, after.rotation ?? 0);
    return { x: after.x + scaled.x, y: after.y + scaled.y };
  };
  return shapes.map(shape => {
    if (shape.id === id) return after;
    if (!isConnector(shape) || shape.locked || (shape.startTarget !== id && shape.endTarget !== id)) return shape;
    const end = { x: shape.x + shape.dx, y: shape.y + shape.dy };
    return setConnectorPoints(shape, shape.startTarget === id ? anchor(shape) : shape,
      shape.endTarget === id ? anchor(end) : end);
  });
}

export function duplicateShapes(shapes: Shape[], offset: number): Shape[] {
  const ids = new Map(shapes.map(shape => [shape.id, crypto.randomUUID()]));
  const groups = new Map<string,string>();
  return shapes.map(shape => {
    if (shape.groupId && !groups.has(shape.groupId)) groups.set(shape.groupId, crypto.randomUUID());
    return {
      ...updateShapeTargets(shape, id => ids.get(id)),
      id: ids.get(shape.id)!,
      groupId: shape.groupId && groups.get(shape.groupId),
      x: shape.x + offset,
      y: shape.y + offset,
    };
  });
}
