import type { Layer } from "konva/lib/Layer";
import type { Text } from "konva/lib/shapes/Text";
import type { Point } from "../types/shapes";

type Stroke = Point & { points: number[]; strokeWidth: number };
type Bounds = { left: number; right: number; top: number; bottom: number };

function overlapLength(from: Point, to: Point, bounds: Bounds): number {
  let enter = 0;
  let exit = 1;
  for (const [start, end, min, max] of [
    [from.x, to.x, bounds.left, bounds.right],
    [from.y, to.y, bounds.top, bounds.bottom],
  ]) {
    if (start === end) {
      if (start < min || start > max) return 0;
      continue;
    }
    const first = (min - start) / (end - start);
    const last = (max - start) / (end - start);
    enter = Math.max(enter, Math.min(first, last));
    exit = Math.min(exit, Math.max(first, last));
    if (exit <= enter) return 0;
  }
  return (exit - enter) * (Math.hypot(to.x - from.x, to.y - from.y) || 1);
}

function textOverlap(text: Text, layer: Layer, stroke: Stroke): number {
  const padding = text.padding();
  const lineHeight = text.fontSize() * text.lineHeight();
  // Leva o traço ao sistema local do texto para respeitar rotação e escala.
  const local = text.getAbsoluteTransform(layer).copy().invert();
  const points: Point[] = [];
  for (let offset = 0; offset + 1 < stroke.points.length; offset += 2) {
    points.push(local.point({ x: stroke.x + stroke.points[offset], y: stroke.y + stroke.points[offset + 1] }));
  }
  const radius = stroke.strokeWidth / 2;
  let score = 0;
  for (const [index, row] of text.textArr.entries()) {
    if (!row.text.trim()) continue;
    const top = padding + index * lineHeight;
    const bounds = {
      left: padding - radius,
      right: padding + row.width + radius,
      top: top - radius,
      bottom: top + lineHeight + radius,
    };
    for (let i = 0; i < Math.max(1, points.length - 1); i++) {
      if (points[i]) score += overlapLength(points[i], points[i + 1] ?? points[i], bounds);
    }
  }
  return score;
}

export function findMarkedText(layer: Layer, stroke: Stroke): string | undefined {
  let bestScore = 0;
  let target: string | undefined;
  for (const text of layer.find<Text>("Text").reverse()) {
    const owner = text.findAncestor(".board-shape");
    if (!owner) continue;
    const score = textOverlap(text, layer, stroke);
    if (score > bestScore) {
      bestScore = score;
      target = owner.id();
    }
  }
  return target;
}
