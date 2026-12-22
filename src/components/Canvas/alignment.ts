import type { Point, Shape } from "../../types/shapes";

export type Alignment = "free" | "grid" | "guides";
export function align(point: Point, mode: Alignment, scale: number, shapes: Shape[], moving: string[], origin: Point) {
  const anchor = shapes.find(s => s.id === moving[0]);
  const guides: Partial<Point> = {};
  const result = { ...point };
  const excluded = new Set(moving);
  for (const axis of ["x", "y"] as const) {
    const value = point[axis] + (anchor ? anchor[axis] - origin[axis] : 0);
    if (mode === "grid") result[axis] += Math.round((value - 10) / 20) * 20 + 10 - value;
    if (mode !== "guides") continue;
    let distance = 6 / scale;
    for (const s of shapes) {
      if (excluded.has(s.id)) continue;
      const size = axis === "x" ? ("width" in s ? s.width : 0) : ("height" in s ? s.height : 0);
      for (const target of [s[axis], s[axis] + (size ?? 0) / 2, s[axis] + (size ?? 0)]) {
        if (Math.abs(target - value) >= distance) continue;
        distance = Math.abs(target - value);
        guides[axis] = target;
        result[axis] = point[axis] + target - value;
      }
    }
  }
  return { result, guides };
}
