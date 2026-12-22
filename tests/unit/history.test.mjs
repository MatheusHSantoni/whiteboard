import { test } from "node:test";
import assert from "node:assert/strict";
import { createHistory, recordEdit, redoEdit, undoEdit } from "../../src/utils/boardHistory.ts";

const square = (id, x = 0) => ({ id, type: "square", x, y: 0, size: 10 });

test("desfaz e refaz edições e descarta o refazer após nova edição", () => {
  const a = [square("a")], b = [...a, square("b")], c = [square("c")];
  let history = recordEdit(recordEdit(createHistory(), a), b);
  history = undoEdit(history);
  assert.equal(history.shapes, a);
  history = redoEdit(history);
  assert.equal(history.shapes, b);
  history = recordEdit(undoEdit(history), c);
  assert.equal(history.shapes, c);
  assert.equal(redoEdit(history), history);
  assert.equal(undoEdit(createHistory()).shapes.length, 0);
});

test("ignora listas iguais e limita o histórico a 50 etapas", () => {
  const start = createHistory([square("a")]);
  assert.equal(recordEdit(start, [...start.shapes]), start);
  let history = start;
  for (let x = 1; x <= 60; x++) history = recordEdit(history, [square("a", x)]);
  assert.equal(history.previous.length, 50);
  while (history.previous.length) history = undoEdit(history);
  assert.equal(history.shapes[0].x, 10);
});

test("agrupa as edições de um mesmo gesto em uma única etapa", () => {
  const gesture = Symbol("borracha");
  let history = createHistory([square("a"), square("b"), square("c")]);
  history = recordEdit(history, history.shapes.slice(1), gesture);
  history = recordEdit(history, history.shapes.slice(1), gesture);
  history = recordEdit(history, [], Symbol("outro"));
  assert.equal(history.previous.length, 2);
  history = undoEdit(undoEdit(history));
  assert.equal(history.shapes.length, 3);
});
