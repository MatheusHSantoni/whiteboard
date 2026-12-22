import type { Shape } from "../types/shapes.ts";

export function starter(kind: string): Shape[] {
  const dev = kind === "dev";
  if (!dev && kind !== "qa") return [];
  const cards = dev ? [
    ["Frontend", "Interface e eventos"],
    ["API", "Rotas e validação"],
    ["Banco de dados", "Tabelas e relações"],
  ] : [
    ["Caso de teste", "Pré-condições\nPassos\nResultado esperado"],
    ["Execução", "☐ Aprovado\n☐ Reprovado\n☐ Bloqueado"],
    ["Bug", "Severidade\nResultado obtido\nEvidência"],
  ];
  const result: Shape[] = [];
  let previous: string | undefined;
  cards.forEach(([title, body], i) => {
    const groupId = crypto.randomUUID();
    const x = 48;
    const y = 48 + i * 190;
    const color = ["#2563eb", "#0f766e", "#b45309"][i];
    result.push(
      { type: "rectangle", id: groupId, groupId, x, y, width: 248, height: 144, color, noFill: true },
      { type: "text", id: crypto.randomUUID(), groupId, x: x + 12, y: y + 10, width: 224, text: title, color, bold: true, fontSize: 20 },
      { type: "text", id: crypto.randomUUID(), groupId, x: x + 12, y: y + 48, width: 224, text: body, fontSize: 16 },
    );
    if (i && dev) result.push({ type: "arrow", id: crypto.randomUUID(), x: x + 124, y: y - 46,
      dx: 0, dy: 46, startTarget: previous, endTarget: groupId });
    previous = groupId;
  });
  return result;
}
