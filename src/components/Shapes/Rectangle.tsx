import "konva/lib/shapes/Rect.js";
import { Rect } from "react-konva/lib/ReactKonvaCore.js";
import { DEFAULT_FILL, type Shape } from "../../types/shapes";

type RectangleProps = {
  shape: Extract<Shape, { type: "square" | "rectangle" }>;
  stroke: string;
  selectionMode?: boolean;
};

export default function Rectangle({ shape, stroke, selectionMode }: RectangleProps) {
  return (
    <Rect
      width={shape.type === "square" ? shape.size : shape.width}
      height={shape.type === "square" ? shape.size : shape.height}
      cornerRadius={4}
      fill={shape.noFill ? "transparent" : shape.fillColor ?? DEFAULT_FILL}
      fillEnabled={!shape.noFill || selectionMode}
      stroke={stroke}
      strokeWidth={2}
    />
  );
}
