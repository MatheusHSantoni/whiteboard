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
  const origin = text.getAbsoluteTransform(layer).point({ x: padding, y: padding });
  const radius = stroke.strokeWidth / 2;
  let score = 0;
  for (const [index, row] of text.textArr.entries()) {
    if (!row.text.trim()) continue;
    const top = origin.y + index * lineHeight;
    const bounds = {
      left: origin.x - radius,
      right: origin.x + row.width + radius,
      top: top - radius,
      bottom: top + lineHeight + radius,
    };
    for (let offset = 0; offset < Math.max(2, stroke.points.length - 2); offset += 2) {
      const from = { x: stroke.x + stroke.points[offset], y: stroke.y + stroke.points[offset + 1] };
      const to = offset + 2 < stroke.points.length
        ? { x: stroke.x + stroke.points[offset + 2], y: stroke.y + stroke.points[offset + 3] }
        : from;
      score += overlapLength(from, to, bounds);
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
