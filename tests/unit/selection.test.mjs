import { duplicateShapes } from "../../src/utils/connectors.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { arrange, selectionUnits } from "../../src/utils/selection.ts";

const rect = { id: "r", x: 0, y: 0, type: "rectangle", width: 90, height: 50, groupId: "g" };
const arrow = { id: "a", x: 90, y: 0, type: "arrow", dx: 40, dy: 5, startTarget: "r", endTarget: "outside", groupId: "g" };

test("alinhar um objeto mantém intacto o conector bloqueado", () => {
  const left = { ...rect, id: "left", x: -50, groupId: undefined };
  const locked = { ...arrow, locked: true };
  const layer = { find: () => [left, rect].map(shape => ({
    id: () => shape.id, getClientRect: () => shape,
  })) };
  const [, moved, connector] = arrange([left, rect, locked], new Set(["left", "r"]), "left", layer);
  assert.equal(moved.x, -50);
  assert.equal(connector, locked);
});

test("duplicar mantém o grupo independente e remapeia apenas conexões internas", () => {
  const copies = duplicateShapes([rect, arrow], 20);
  assert.equal(copies[0].x, 20);
  assert.notEqual(copies[0].groupId, "g");
  assert.equal(copies[1].startTarget, copies[0].id);
  assert.equal(copies[1].endTarget, undefined);
  assert.equal(selectionUnits([rect, arrow, ...copies]).length, 2);
});

test("a ordem das camadas preserva a ordem interna da seleção", () => {
  const other = { ...rect, id: "outside", groupId: undefined };
  const ids = new Set(["a", "r"]);
  const front = arrange([rect, other, arrow], ids, "front", null);
  assert.deepEqual(front, [other, rect, arrow]);
  assert.deepEqual(arrange(front, ids, "back", null), [rect, arrow, other]);
});
