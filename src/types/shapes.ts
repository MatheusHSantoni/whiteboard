export type Point = { x: number; y: number };
export type DrawingTool = "rectangle" | "circle" | "arrow" | "line";
export type FreehandTool = "pencil" | "marker";
export type Tool = "select" | "hand" | "erase" | "text" | "diamond" | "sticky" | DrawingTool | FreehandTool;

export const MAX_STROKE_POINTS = 8192;
export const MAX_STROKE_WIDTH = 64;

export const FONTS = {
  system: { label: "Sistema", stack: "system-ui, sans-serif" },
  handwriting: { label: "Manuscrita", stack: "Segoe Print, Bradley Hand, Comic Sans MS, cursive" },
  caveat: { label: "Caveat", stack: "Caveat, cursive" },
  verdana: { label: "Verdana", stack: "Verdana, Geneva, sans-serif" },
  arial: { label: "Arial", stack: "Arial, Helvetica, sans-serif" },
  calibri: { label: "Calibri", stack: "Calibri, Carlito, sans-serif" },
  times: { label: "Times New Roman", stack: "Times New Roman, Times, serif" },
  georgia: { label: "Georgia", stack: "Georgia, serif" },
  mono: { label: "Monoespaçada", stack: "monospace" },
};
export const FONT_SIZES = [12, 16, 20, 24, 32, 40, 48];
export const DEFAULT_FILL = "#f1efff";
export const DEFAULT_FONT_SIZE = 20;
export const DEFAULT_TEXT_WIDTH = 280;
const MIN_TEXT_WIDTH = 48;
const MAX_TEXT_WIDTH = 4096;
const MIN_FONT_SIZE = 8;
const MAX_FONT_SIZE = 192;

export type ElementStyle = {
  dashed?: boolean;
  arrowStyle?: "end" | "both" | "open";
  color?: string;
  fillColor?: string;
  noFill?: boolean;
  font?: keyof typeof FONTS;
  fontSize?: number;
  bold?: boolean;
};

export type TextMark = { index: number; color?: string; highlight?: string; bold?: boolean };

type PositionedShape = Point & ElementStyle & { id: string; rotation?: number; groupId?: string; noteId?: string; locked?: boolean };

export type Connector = PositionedShape & {
  type: "arrow" | "line";
  dx: number;
  dy: number;
  bend?: Point;
  startTarget?: string;
  endTarget?: string;
};

export type Shape = Connector | (PositionedShape & (
  | { type: "square"; size: number }
  | { type: "rectangle"; width: number; height: number; diamond?: boolean; sticky?: "placeholder" | "written"; noteShape?: NoteShape; minHeight?: number }
  | { type: "circle"; radius: number }
  | { type: "image"; src: string; width: number; height: number }
  | { type: "text"; text: string; marks?: TextMark[]; width?: number }
  | { type: "pencil"; points: number[]; strokeWidth: number }
  | { type: "marker"; points: number[]; strokeWidth: number; textTarget?: string }
));

export const NOTE_SHAPES = ["rect", "rounded", "oval", "bubble"] as const;
export type NoteShape = typeof NOTE_SHAPES[number];

export type TextGeometry = Point & { width: number; fontSize: number };
export type TextResizeHandle = "left" | "right" | "top-left" | "top-right" | "bottom-left" | "bottom-right";

export function resizeText(
  shape: Extract<Shape, { type: "text" }>,
  handle: TextResizeHandle,
  delta: Point,
  height: number,
): TextGeometry {
  const width = shape.width ?? DEFAULT_TEXT_WIDTH;
  const fontSize = shape.fontSize ?? DEFAULT_FONT_SIZE;
  const left = handle.endsWith("left");
  const top = handle.startsWith("top");
  const horizontal = left ? -delta.x : delta.x;
  const corner = handle !== "left" && handle !== "right";
  if (!corner) {
    const nextWidth = Math.round(Math.max(MIN_TEXT_WIDTH, Math.min(MAX_TEXT_WIDTH, width + horizontal)));
    return { x: left ? shape.x + width - nextWidth : shape.x, y: shape.y, width: nextWidth, fontSize };
  }

  const vertical = top ? -delta.y : delta.y;
  const projectedScale = 1 + (horizontal * width + vertical * height) / (width ** 2 + height ** 2);
  const minSize = Math.max(MIN_FONT_SIZE, Math.ceil(fontSize * MIN_TEXT_WIDTH / width));
  const maxSize = Math.min(MAX_FONT_SIZE, Math.floor(fontSize * MAX_TEXT_WIDTH / width));
  const nextFontSize = Math.max(minSize, Math.min(maxSize, Math.round(fontSize * projectedScale)));
  const scale = nextFontSize / fontSize;
  const nextWidth = Math.round(width * scale);
  return {
    x: left ? shape.x + width - nextWidth : shape.x,
    y: top ? shape.y + height * (1 - scale) : shape.y,
    width: nextWidth,
    fontSize: nextFontSize,
  };
}

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGE_DIMENSION = 4096;

export const MAX_TEXT_LENGTH = 500;
export const DEFAULT_DRAWING_COLOR = "#293452";

export function createDrawing(
  id: string,
  type: DrawingTool,
  start: Point,
  end: Point,
  /** Tamanho mínimo em unidades do quadro; o editor converte 5 px de tela conforme o zoom. */
  minSize = 5,
): Shape | null {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const width = Math.abs(dx);
  const height = Math.abs(dy);
  if (Math.max(width, height) < minSize) return null;

  if (type === "arrow" || type === "line") return { id, type, ...start, dx, dy };
  if (type === "circle") {
    // Anchor the bounding square at the first corner while storing the original center/radius format.
    const radius = Math.max(width, height) / 2;
    const x = start.x + (dx < 0 ? -radius : radius);
    const y = start.y + (dy < 0 ? -radius : radius);
    return { id, type, x, y, radius };
  }
  if (width === 0 || height === 0) return null;

  return { id, type, x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), width, height };
}

function isPositiveNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function resizeShape(shape: Shape, point: Point): Shape {
  const { x, y } = point;
  if (shape.type === "rectangle") {
    return { ...shape, width: Math.max(5, x), height: Math.max(5, y) };
  }
  if (shape.type === "text") {
    return { ...shape, width: Math.round(Math.max(MIN_TEXT_WIDTH, Math.min(MAX_TEXT_WIDTH, x))) };
  }
  if (shape.type === "square") return { ...shape, size: Math.max(5, x, y) };
  if (shape.type === "circle") return { ...shape, radius: Math.max(5, x) };
  if ((shape.type === "arrow" || shape.type === "line") && Math.hypot(x, y) >= 5) {
    return { ...shape, dx: x, dy: y };
  }
  return shape;
}

export function isShape(value: unknown): value is Shape {
  if (typeof value !== "object" || value === null) return false;
  const shape = value as Record<string, unknown>;
  if (typeof shape.id !== "string" || !shape.id ||
      !Number.isFinite(shape.x) || !Number.isFinite(shape.y)) return false;

  if (shape.rotation !== undefined && !Number.isFinite(shape.rotation)) return false;
  if (shape.dashed !== undefined && typeof shape.dashed !== "boolean") return false;
  if (shape.arrowStyle !== undefined && !["end", "both", "open"].some(value => value === shape.arrowStyle)) return false;
  if (shape.noteId !== undefined && (typeof shape.noteId !== "string" || !shape.noteId.trim() || shape.noteId.length > 256 ||
      (shape.type !== "text" && shape.type !== "rectangle"))) return false;
  if (shape.color !== undefined &&
      (typeof shape.color !== "string" || !/^#[\da-f]{6}$/i.test(shape.color))) return false;

  if (shape.noFill !== undefined && typeof shape.noFill !== "boolean") return false;
  if (shape.fillColor !== undefined &&
      (typeof shape.fillColor !== "string" || !/^#[\da-f]{6}$/i.test(shape.fillColor))) return false;
  if (shape.font !== undefined &&
      (typeof shape.font !== "string" || !Object.hasOwn(FONTS, shape.font))) return false;
  if (shape.bold !== undefined && typeof shape.bold !== "boolean") return false;
  if (shape.locked !== undefined && typeof shape.locked !== "boolean") return false;
  if (shape.groupId !== undefined && (typeof shape.groupId !== "string" ||
      !shape.groupId.trim() || shape.groupId.length > 256)) return false;
  if (shape.diamond !== undefined && (shape.type !== "rectangle" || typeof shape.diamond !== "boolean")) return false;
  if (shape.sticky !== undefined && (shape.type !== "rectangle" ||
      (shape.sticky !== "placeholder" && shape.sticky !== "written"))) return false;
  if (shape.noteShape !== undefined && (shape.type !== "rectangle" ||
      !NOTE_SHAPES.some(value => value === shape.noteShape))) return false;
  if (shape.minHeight !== undefined && (shape.type !== "rectangle" || !isPositiveNumber(shape.minHeight) ||
      shape.minHeight > 4096)) return false;
  if (shape.fontSize !== undefined &&
      (typeof shape.fontSize !== "number" || !Number.isInteger(shape.fontSize) ||
        shape.fontSize < MIN_FONT_SIZE || shape.fontSize > MAX_FONT_SIZE)) return false;

  switch (shape.type) {
    case "square":
      return isPositiveNumber(shape.size);
    case "rectangle":
      return isPositiveNumber(shape.width) && isPositiveNumber(shape.height);
    case "circle":
      return isPositiveNumber(shape.radius);
    case "arrow":
    case "line":
      return Number.isFinite(shape.dx) && Number.isFinite(shape.dy) &&
        (shape.dx !== 0 || shape.dy !== 0) &&
        [shape.startTarget, shape.endTarget].every((id) =>
          id === undefined || (typeof id === "string" && !!id && id !== shape.id)) &&
        (shape.bend === undefined || (typeof shape.bend === "object" && shape.bend !== null &&
          "x" in shape.bend && "y" in shape.bend &&
          Number.isFinite(shape.bend.x) && Number.isFinite(shape.bend.y)));
    case "image":
      return typeof shape.src === "string" && shape.src.length <= 4 * Math.ceil(MAX_IMAGE_BYTES / 3) + 32 &&
        /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(shape.src) &&
        [shape.width, shape.height].every((size) =>
          typeof size === "number" && size > 0 && size <= MAX_IMAGE_DIMENSION,
        );
    case "pencil":
    case "marker":
      return (shape.type !== "marker" || shape.textTarget === undefined ||
        (typeof shape.textTarget === "string" && !!shape.textTarget && shape.textTarget !== shape.id)) &&
        typeof shape.strokeWidth === "number" && shape.strokeWidth >= 1 &&
        shape.strokeWidth <= MAX_STROKE_WIDTH &&
        Array.isArray(shape.points) && shape.points.length >= 2 &&
        shape.points.length <= MAX_STROKE_POINTS * 2 && shape.points.length % 2 === 0 &&
        validStrokePoints(shape.points);
    case "text":
      return typeof shape.text === "string" && shape.text.length <= MAX_TEXT_LENGTH &&
        shape.text.trim().length > 0 && validTextMarks(shape.marks, shape.text.length) &&
        (shape.width === undefined || (typeof shape.width === "number" &&
          shape.width >= MIN_TEXT_WIDTH && shape.width <= MAX_TEXT_WIDTH));
    default:
      return false;
  }
}

function validStrokePoints(points: unknown[]): boolean {
  for (const point of points) {
    if (!Number.isFinite(point)) return false;
  }
  return true;
}

function validTextMarks(value: unknown, length: number): boolean {
  if (value === undefined) return true;
  if (!Array.isArray(value) || value.length > length) return false;
  const indexes = new Set<number>();
  for (const mark of value) {
    if (!mark || typeof mark !== "object" || !Number.isInteger(mark.index) ||
        mark.index < 0 || mark.index >= length || indexes.has(mark.index)) return false;
    indexes.add(mark.index);
    if (mark.bold !== undefined && typeof mark.bold !== "boolean") return false;
    if (![mark.color, mark.highlight].every((color) =>
      color === undefined || (typeof color === "string" && /^#[\da-f]{6}$/i.test(color)))) return false;
  }
  return true;
}

export function isShapeList(value: unknown): value is Shape[] {
  if (!Array.isArray(value)) return false;

  const ids = new Set<string>();
  for (const shape of value) {
    if (!isShape(shape) || ids.has(shape.id)) return false;
    ids.add(shape.id);
  }
  return true;
}

// Keep stored boards readable even when newer import limits are stricter.
const MAX_COORDINATE = 10_000_000;
export const MAX_BACKUP_BYTES = 50 * 1024 * 1024;

export function hasImageSignature(src: string) {
  const comma = src.indexOf(",");
  const encoded = src.slice(comma + 1);
  const bytes = encoded.length / 4 * 3 - (encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0);
  if (encoded.length % 4 || bytes < 12 || bytes > MAX_IMAGE_BYTES) return false;
  let header: string;
  try {
    header = atob(encoded.slice(0, 16));
  } catch {
    return false;
  }
  switch (src.slice(0, comma)) {
    case "data:image/png;base64": return header.startsWith("\x89PNG\r\n\x1a\n");
    case "data:image/jpeg;base64": return header.startsWith("\xff\xd8\xff");
    case "data:image/webp;base64": return header.startsWith("RIFF") && header.endsWith("WEBP");
    default: return false;
  }
}

export function isImportableBoard(value: unknown): value is Shape[] {
  if (!Array.isArray(value) || value.length > 50_000 || !isShapeList(value)) return false;
  const targets = new Map(value.map((shape) => [shape.id, shape.type]));
  const bounded = (n: number) => Math.abs(n) <= MAX_COORDINATE;
  const validTarget = (id?: string) => {
    if (id === undefined) return true;
    const type = targets.get(id);
    return type !== undefined && type !== "line" && type !== "arrow";
  };
  return value.every((shape) => {
    if (shape.id.length > 256 || !bounded(shape.x) || !bounded(shape.y)) return false;
    switch (shape.type) {
      case "rectangle": return bounded(shape.width) && bounded(shape.height);
      case "circle": return bounded(shape.radius);
      case "square": return bounded(shape.size);
      case "line":
      case "arrow":
        return bounded(shape.dx) && bounded(shape.dy) &&
          (!shape.bend || (bounded(shape.bend.x) && bounded(shape.bend.y))) &&
          validTarget(shape.startTarget) && validTarget(shape.endTarget);
      case "marker":
        return (!shape.textTarget || targets.get(shape.textTarget) === "text") && shape.points.every(bounded);
      case "pencil": return shape.points.every(bounded);
      case "image": return hasImageSignature(shape.src);
      case "text": return true;
    }
  });
}
