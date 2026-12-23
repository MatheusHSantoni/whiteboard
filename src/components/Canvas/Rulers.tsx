import { memo, useLayoutEffect, useRef } from "react";
import { rulerTicks } from "./rulerTicks";

type Props = { width: number; height: number; x: number; y: number; scale: number; dark: boolean };
const thickness = 16;

function Axis({ length, offset, scale, dark, vertical = false }: {
  length: number; offset: number; scale: number; dark: boolean; vertical?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const ratio = window.devicePixelRatio || 1;
    const width = Math.ceil((vertical ? thickness : length) * ratio);
    const height = Math.ceil((vertical ? length : thickness) * ratio);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (vertical) ctx.transform(0, 1, 1, 0, 0, 0);
    ctx.fillStyle = dark ? "#232931" : "#f1f4f8";
    ctx.fillRect(0, 0, length, thickness);
    ctx.fillStyle = dark ? "#4c5664" : "#c8d1dd";
    ctx.fillRect(0, thickness - 1, length, 1);
    ctx.font = "10px system-ui";
    for (const { position, label, size } of rulerTicks(length, offset, scale)) {
      ctx.fillStyle = dark ? "#99a8bc" : "#8290a3";
      ctx.fillRect(Math.round(position), thickness - size, 1, size);
      if (!label) continue;
      ctx.fillStyle = dark ? "#e2e8f0" : "#475569";
      if (vertical) {
        ctx.save();
        ctx.transform(1, 0, 0, -1, 0, thickness);
        ctx.fillText(label, position + 3, 13);
        ctx.restore();
      } else ctx.fillText(label, position + 3, 10);
    }
  }, [length, offset, scale, dark, vertical]);
  return <canvas ref={ref} style={{ position: "absolute", top: 0, left: 0,
    width: vertical ? thickness : "100%", height: vertical ? "100%" : thickness }} />;
}

export default memo(function Rulers({ width, height, x, y, scale, dark }: Props) {
  return <div aria-hidden="true" className="board-rulers" style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
    <Axis length={width} offset={x} scale={scale} dark={dark} />
    <Axis length={height} offset={y} scale={scale} dark={dark} vertical />
  </div>;
});
