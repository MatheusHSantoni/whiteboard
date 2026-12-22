import "konva/lib/shapes/Rect.js";
import "konva/lib/shapes/Line.js";
import { Line, Rect } from "react-konva/lib/ReactKonvaCore.js";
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
  return (
    <Rect
      width={shape.type === "square" ? shape.size : shape.width}
      height={shape.type === "square" ? shape.size : shape.height}
      cornerRadius={4}
      fill={shape.noFill ? "transparent" : shape.fillColor ?? DEFAULT_FILL}
      fillEnabled={!shape.noFill || selectionMode}
      stroke={stroke}
      strokeWidth={2}
      dash={shape.dashed ? [9,6] : []}
    />
  );
}
