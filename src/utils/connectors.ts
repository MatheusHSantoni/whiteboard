import type { Connector, Point, Shape } from "../types/shapes";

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

export function updateConnectorTargets(shape: Shape, replace: (id: string) => string | undefined): Shape {
  if (!isConnector(shape)) return shape;
  const startTarget = shape.startTarget && replace(shape.startTarget);
  const endTarget = shape.endTarget && replace(shape.endTarget);
  if (startTarget === shape.startTarget && endTarget === shape.endTarget) return shape;
  return { ...shape, startTarget, endTarget };
}

export function moveConnectedShapes(shapes: Shape[], ids: string[], delta: Point): Shape[] {
  const moving = new Set(ids);
  const targets = new Set(shapes.filter((shape) => !isConnector(shape)).map(({ id }) => id));
  const follows = (owner: string, target?: string) =>
    moving.has(target && targets.has(target) ? target : owner);

  return shapes.map((shape) => {
    if (!isConnector(shape)) {
      return moving.has(shape.id) ? { ...shape, x: shape.x + delta.x, y: shape.y + delta.y } : shape;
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
