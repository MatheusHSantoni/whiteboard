import type { Layer } from "konva/lib/Layer";
import type { Shape } from "../types/shapes";
import { isConnector, setConnectorPoints, updateShapeTargets } from "./connectors.ts";

export function cloneSelection(selection: Shape[], offset: number): Shape[] {
  const ids = new Map(selection.map(({ id }) => [id, crypto.randomUUID()]));
  const groups = new Map<string, string>();
  return selection.map((shape) => {
    const copy = {
      ...updateShapeTargets(shape, (id) => ids.get(id)),
      id: ids.get(shape.id)!,
      x: shape.x + offset,
      y: shape.y + offset,
    };
    if (shape.groupId) {
      if (!groups.has(shape.groupId)) groups.set(shape.groupId, crypto.randomUUID());
      copy.groupId = groups.get(shape.groupId);
    }
    return copy;
  });
}

export function selectionUnits(selected: Shape[]) {
  const groups = new Map<string, string[]>();
  for (const shape of selected) {
    const key = shape.groupId ? "group:" + shape.groupId : "shape:" + shape.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(shape.id);
  }
  return [...groups.values()];
}

export type Arrangement = "front" | "back" | "left" | "top" | "right" | "bottom";

export function arrange(shapes: Shape[], ids: Set<string>, action: Arrangement, layer: Layer | null) {
  const selected = shapes.filter((shape) => ids.has(shape.id));
  if (action === "front" || action === "back") {
    const rest = shapes.filter((shape) => !ids.has(shape.id));
    return action === "front" ? [...rest, ...selected] : [...selected, ...rest];
  }
  if (!layer) return shapes;
  const horizontal = action === "left" || action === "right";
  const leading = action === "left" || action === "top";
  const edge = leading ? Math.min : Math.max;
  const positions = new Map<string, number>();
  for (const node of layer.find(".board-shape")) {
    if (!ids.has(node.id())) continue;
    const bounds = node.getClientRect({ relativeTo: layer, skipShadow: true });
    const origin = horizontal ? bounds.x : bounds.y;
    positions.set(node.id(), leading ? origin : origin + (horizontal ? bounds.width : bounds.height));
  }
  if (positions.size !== ids.size) return shapes;
  const target = [...positions.values()].reduce((a, b) => edge(a, b));
  const shifts = new Map<string, number>();
  for (const unit of selectionUnits(selected)) {
    const distance = target - unit.map((id) => positions.get(id)!).reduce((a, b) => edge(a, b));
    for (const id of unit) shifts.set(id, distance);
  }
  for (const shape of shapes) {
    if (shape.type === "marker" && shape.textTarget && shifts.has(shape.textTarget)) {
      shifts.set(shape.id, shifts.get(shape.textTarget)!);
    }
  }
  const axis = horizontal ? "x" : "y";
  return shapes.map((shape) => {
    const shift = shifts.get(shape.id) ?? 0;
    if (!isConnector(shape)) return shift ? { ...shape, [axis]: shape[axis] + shift } : shape;
    const start = shape.startTarget ? shifts.get(shape.startTarget) ?? 0 : shift;
    const end = shape.endTarget ? shifts.get(shape.endTarget) ?? 0 : shift;
    if (start === end) return start ? { ...shape, [axis]: shape[axis] + start } : shape;
    const point = { x: shape.x + shape.dx, y: shape.y + shape.dy };
    return setConnectorPoints(shape, { ...shape, [axis]: shape[axis] + start }, { ...point, [axis]: point[axis] + end });
  });
}
