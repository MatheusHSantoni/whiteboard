import type { Point, Shape } from "../types/shapes";
export const templates = ["Nota adesiva", "Plano de aula"] as const;
export function makeTemplate(kind: typeof templates[number], center: Point) {
  const items: Shape[] = [];
  function box(dx: number, dy: number, text: string, fillColor: string, width: number, height: number, sticky?: "placeholder") {
    const groupId = crypto.randomUUID();
    const x = center.x + dx;
    const y = center.y + dy;
    items.push(
      { id: groupId, groupId, type: "rectangle", x, y, width, height, fillColor, color: fillColor, sticky },
      { id: crypto.randomUUID(), groupId, type: "text", x: x + 14, y: y + 16, width: width - 28, text, fontSize: 18, color: "#283557" },
    );
  }
  switch(kind) {
    case "Nota adesiva": box(-96,-85,"Minha nota","#ffeb95",192,170,"placeholder"); break;
    case "Plano de aula":
      ["Objetivos","Atividade","Revisão"].forEach((t,i)=>box(-290+200*i,-125,t,["#d5f6ec","#fff0be","#e5dfff"][i],180,250));
      break;
  }
  return items;
}
