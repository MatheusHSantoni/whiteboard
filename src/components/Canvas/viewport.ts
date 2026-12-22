import type { Point, Shape } from "../../types/shapes";

type Bounds = { left: number; top: number; right: number; bottom: number };
const strokes = new WeakMap<number[], Bounds>();

function strokeBounds(points: number[]) {
  const cached = strokes.get(points);
  if (cached) return cached;
  const bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (let i = 0; i < points.length; i += 2) {
    bounds.left = Math.min(bounds.left, points[i]);
    bounds.top = Math.min(bounds.top, points[i + 1]);
    bounds.right = Math.max(bounds.right, points[i]);
    bounds.bottom = Math.max(bounds.bottom, points[i + 1]);
  }
  strokes.set(points, bounds);
  return bounds;
}

export function viewportBounds(offset: Point, scale: number, size: { width: number; height: number }): Bounds {
  const margin = 64 + 32 * scale;
  return {
    left: (-offset.x - margin) / scale,
    top: (-offset.y - margin) / scale,
    right: (size.width - offset.x + margin) / scale,
    bottom: (size.height - offset.y + margin) / scale,
  };
}

export function inViewport(shape: Shape, view: Bounds) {
  const { x, y } = shape;
  function intersects(left: number, top: number, right: number, bottom: number) {
    return x + right >= view.left && x + left <= view.right && y + bottom >= view.top && y + top <= view.bottom;
  }
  switch (shape.type) {
    // Keep decoded bitmaps mounted so synchronous export never captures a loading image.
    case "image": return true;
    case "text": {
      const size = shape.fontSize ?? 20;
      return intersects(-size, -size, (shape.width ?? 280) + size, (shape.text.length + 2) * size + 8);
    }
    case "square": return intersects(0, 0, shape.size, shape.size);
    case "rectangle": return intersects(0, 0, shape.width, shape.height);
    case "circle": return intersects(-shape.radius, -shape.radius, shape.radius, shape.radius);
    case "arrow":
    case "line":
      if (shape.bend) return true;
      return intersects(Math.min(0, shape.dx), Math.min(0, shape.dy), Math.max(0, shape.dx), Math.max(0, shape.dy));
    case "pencil":
    case "marker": {
      const bounds = strokeBounds(shape.points);
      return intersects(bounds.left, bounds.top, bounds.right, bounds.bottom);
    }
  }
}

export function expandGroups(shapes: Shape[], ids: string[]) {
  const selected = new Set(ids);
  const groups = new Set<string>();
  for (const shape of shapes) {
    if (shape.groupId && selected.has(shape.id)) groups.add(shape.groupId);
  }
  if (!groups.size) return ids;
  for (const shape of shapes) {
    if (shape.groupId && groups.has(shape.groupId)) selected.add(shape.id);
  }
  return [...selected];
}
