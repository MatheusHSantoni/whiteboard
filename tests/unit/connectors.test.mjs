import { test } from "node:test";
import assert from "node:assert/strict";
import { transformTarget } from "../../src/utils/connectors.ts";

const arrow = { id: "a", type: "arrow", x: 110, y: 60, dx: 100, dy: 20, startTarget: "r" };
const rectangle = { id: "r", type: "rectangle", x: 10, y: 10, width: 100, height: 100 };

test("ajusta a origem proporcionalmente e conserva a curva e a ponta livre", () => {
  const curved = { ...arrow, bend: { x: 40, y: -20 } };
  const [, adjusted] = transformTarget([rectangle, curved], "r",
    (shape) => ({ ...shape, width: 40, height: 80 }));
  assert.deepEqual(adjusted, { ...curved, x: 50, y: 50, dx: 160, dy: 30, bend: { x: 100, y: -10 } });
});

test("ajusta as duas pontas relativas ao centro do círculo", () => {
  const circle = { id: "r", type: "circle", x: 160, y: 60, radius: 50 };
  const line = { ...arrow, type: "line", dy: 0, endTarget: "r" };
  const [, adjusted] = transformTarget([circle, line], "r", (shape) => ({ ...shape, radius: 20 }));
  assert.deepEqual(adjusted, { ...line, x: 140, dx: 40, bend: undefined });
});

test("preserva a distância da borda e ignora alterações de cor", () => {
  const edge = { ...arrow, x: 111 };
  const [, unchanged] = transformTarget([rectangle, edge], "r", (shape) => ({ ...shape, color: "#ff0000" }));
  assert.equal(unchanged, edge);
  const [, moved] = transformTarget([rectangle, edge], "r", (shape) => ({ ...shape, width: 500 }));
  assert.equal(moved.x, 511);
});

test("rotação acompanha a forma e respeita o bloqueio", () => {
  const locked = { ...arrow, id: "b", locked: true };
  const [, rotated, fixed] = transformTarget([rectangle, arrow, locked], "r",
    shape => ({ ...shape, rotation: 90 }));
  assert.ok(Math.abs(rotated.x + 40) < 1e-8);
  assert.equal(rotated.y, 110);
  assert.equal(fixed, locked);
});
