import type { Point } from "../types/shapes.ts";

const BOARD_SURFACES = [[255, 255, 255], [248, 250, 252], [18, 18, 18]] as const;

export function getBoardSurface(percent: number) {
  const [start, end] = percent <= 50 ? BOARD_SURFACES.slice(0, 2) : BOARD_SURFACES.slice(1);
  const progress = (percent <= 50 ? percent : percent - 50) / 50;
  const [r, g, b] = start.map((value, index) => Math.round(value + (end[index] - value) * progress));
  const [red, green, blue] = [r, g, b].map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return {
    color: `rgb(${r}, ${g}, ${b})`,
    dark: 0.2126 * red + 0.7152 * green + 0.0722 * blue <= 0.18,
  };
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 500;
const ZOOM_STEP = 25;
/** Um clique da roda do mouse (deltaY ≈ 100) equivale a um passo de 25%. */
export const WHEEL_ZOOM_BASE = 1.25;

export type BoardView = { zoom: number; offset: Point };

export function round(value: number) {
  return Math.round(value * 100) / 100 + 0;
}

export function clampZoom(zoom: number) {
  return round(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom)));
}

export type BoardPattern = "grid" | "lines" | "none";
export type BoardViewSettings = BoardView & { surface: number; pattern: BoardPattern };

export function parseViewSettings(serialized: string | null): BoardViewSettings {
  const defaults: BoardViewSettings = {
    zoom: 100, surface: 50, pattern: "grid", offset: { x: 0, y: 0 },
  };
  try {
    const value = JSON.parse(serialized ?? "null");
    if (Number.isFinite(value?.zoom)) defaults.zoom = clampZoom(value.zoom);
    if (Number.isInteger(value?.surface) && value.surface >= 0 && value.surface <= 100) {
      defaults.surface = value.surface;
    }
    if (value?.pattern === "grid" || value?.pattern === "lines" || value?.pattern === "none") {
      defaults.pattern = value.pattern;
    } else if (typeof value?.grid === "boolean") {
      // Compatibilidade com quadros criados antes do fundo pautado.
      defaults.pattern = value.grid ? "grid" : "none";
    }
    if (Number.isFinite(value?.offset?.x) && Number.isFinite(value?.offset?.y)) {
      defaults.offset = { x: value.offset.x, y: value.offset.y };
    }
  } catch { /* Preferências inválidas não impedem a abertura do quadro. */ }
  return defaults;
}

export function readViewSettings(key: string): BoardViewSettings {
  try {
    return parseViewSettings(localStorage.getItem(key));
  } catch {
    return parseViewSettings(null);
  }
}

export function patternSize(pattern: BoardPattern, scale: number): string {
  return pattern === "lines"
    ? `100% ${Math.max(4, 32 * scale)}px`
    : `${Math.max(3, 20 * scale)}px ${Math.max(3, 20 * scale)}px`;
}

/** Avança para o próximo múltiplo de 25%, mesmo partindo de um zoom livre (roda ou pinça). */
export function stepZoom(zoom: number, direction: 1 | -1) {
  const next = direction > 0 ? Math.floor(zoom / ZOOM_STEP + 1e-9) * ZOOM_STEP + ZOOM_STEP
    : Math.ceil(zoom / ZOOM_STEP - 1e-9) * ZOOM_STEP - ZOOM_STEP;
  return clampZoom(next);
}

export function zoomView(view: BoardView, zoom: number, anchor: Point): BoardView {
  const next = clampZoom(zoom);
  if (next === view.zoom) return view;
  const ratio = next / view.zoom;
  return {
    zoom: next,
    offset: {
      x: round(anchor.x - (anchor.x - view.offset.x) * ratio),
      y: round(anchor.y - (anchor.y - view.offset.y) * ratio),
    },
  };
}

export type TouchPair = { center: Point; distance: number };
export type PinchStart = { distance: number; anchor: Point; scale: number };

export function touchPair(points: Iterable<Point>): TouchPair | undefined {
  const [a, b] = points;
  if (!a || !b) return;
  return {
    distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
  };
}

export function startPinch(pair: TouchPair, offset: Point, scale: number): PinchStart {
  return {
    distance: pair.distance,
    scale,
    anchor: { x: (pair.center.x - offset.x) / scale, y: (pair.center.y - offset.y) / scale },
  };
}

export function pinchView(start: PinchStart, pair: TouchPair): BoardView {
  const zoom = clampZoom(start.scale * 100 * pair.distance / start.distance);
  const scale = zoom / 100;
  return {
    zoom,
    offset: {
      x: round(pair.center.x - start.anchor.x * scale),
      y: round(pair.center.y - start.anchor.y * scale),
    },
  };
}
