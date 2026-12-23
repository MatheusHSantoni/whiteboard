import "konva/lib/shapes/Rect.js";
import "konva/lib/shapes/Line.js";
import "konva/lib/shapes/Ellipse.js";
import "konva/lib/shapes/Path.js";
import { Ellipse, Line, Path, Rect } from "react-konva/lib/ReactKonvaCore.js";
import { DEFAULT_FILL, type Shape } from "../../types/shapes";

type RectangleProps = {
  shape: Extract<Shape, { type: "square" | "rectangle" }>;
  stroke: string;
  selectionMode?: boolean;
};

export default function Rectangle({ shape, stroke, selectionMode }: RectangleProps) {
  if (shape.type === "rectangle" && shape.diamond) {
    const { width, height } = shape;
    return (
      <Line
        points={[width / 2, 0, width, height / 2, width / 2, height, 0, height / 2]}
        closed
        lineJoin="round"
        fill={shape.noFill ? "transparent" : shape.fillColor ?? DEFAULT_FILL}
        fillEnabled={!shape.noFill || selectionMode}
        stroke={stroke}
        strokeWidth={2}
        dash={shape.dashed ? [9,6] : []}
      />
    );
  }
  const fill = shape.noFill ? "transparent" : shape.fillColor ?? DEFAULT_FILL;
  const paint = { fill, fillEnabled: !shape.noFill || selectionMode, stroke, strokeWidth: 2, dash: shape.dashed ? [9,6] : [] };
  if (shape.type === "rectangle" && shape.noteShape === "oval") {
    return <Ellipse x={shape.width / 2} y={shape.height / 2} radiusX={shape.width / 2} radiusY={shape.height / 2} {...paint} />;
  }
  if (shape.type === "rectangle" && shape.noteShape === "bubble") {
    // Balão de fala: a ponta fica abaixo do papel, sem ocupar a área do texto.
    const { width: w, height: h } = shape;
    const r = Math.min(12, w / 4, h / 4), tail = Math.min(22, h / 4), t = Math.min(w * 0.2, 40);
    return <Path lineJoin="round" {...paint} data={`M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}` +
      `A${r} ${r} 0 0 1 ${w - r} ${h}H${t + tail}L${t} ${h + tail}V${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`} />;
  }
  return (
    <Rect
      width={shape.type === "square" ? shape.size : shape.width}
      height={shape.type === "square" ? shape.size : shape.height}
      cornerRadius={shape.type === "rectangle" && shape.noteShape === "rounded"
        ? Math.min(28, shape.width / 4, shape.height / 4) : 4}
      fill={shape.noFill ? "transparent" : shape.fillColor ?? DEFAULT_FILL}
      fillEnabled={!shape.noFill || selectionMode}
      stroke={stroke}
      strokeWidth={2}
      dash={shape.dashed ? [9,6] : []}
    />
  );
}
