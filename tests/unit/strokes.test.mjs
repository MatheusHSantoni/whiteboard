import { test } from "node:test";
import assert from "node:assert/strict";
import { eraseStroke } from "../../src/utils/eraseStroke.ts";
import { recognizeStroke } from "../../src/components/Canvas/recognizeStroke.ts";

const pencil = { type: "pencil", id: "a", x: 100, y: 200, strokeWidth: 2, points: [0, 0, 100, 0] };

test("borracha respeita o giro e o modo de apagar o objeto inteiro", () => {
  const stroke = { ...pencil, rotation: 90 };
  const erase = (point, whole) => eraseStroke(stroke, point, point, 4, () => "b", whole);
  assert.deepEqual(erase({ x: 150, y: 200 }), [stroke]);
  const fragments = erase({ x: 100, y: 250 });
  assert.deepEqual(fragments.map(item => item.points.map(Math.round)), [[0, 0, 45, 0], [55, 0, 100, 0]]);
  assert.equal(fragments[1].rotation, 90);
  assert.deepEqual(erase({ x: 100, y: 250 }, true), []);
});

test("reconhece contornos simples, preserva rabiscos e marca-texto", () => {
  assert.equal(recognizeStroke(pencil).type, "line");
  const rectangle = [0,0, 100,0, 100,50, 0,50, 0,0];
  assert.equal(recognizeStroke({ ...pencil, points: rectangle }).type, "rectangle");
  const circle = Array.from({ length: 33 }, (_, i) => {
    const a = i * Math.PI / 16;
    return [50 * Math.cos(a) - 50, 50 * Math.sin(a)];
  }).flat();
  assert.equal(recognizeStroke({ ...pencil, points: circle }).type, "circle");
  assert.equal(recognizeStroke({ ...pencil, points: [0,0, 30,20, 50,-20, 100,0] }).type, "pencil");
  assert.equal(recognizeStroke({ ...pencil, type: "marker" }).type, "marker");
});
