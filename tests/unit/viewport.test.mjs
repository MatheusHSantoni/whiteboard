import assert from "node:assert/strict";
import { test } from "node:test";
import { expandSelection } from "../../src/utils/connectors.ts";
import { inViewport, viewportBounds } from "../../src/components/Canvas/viewport.ts";

const shape = { id: "a", type: "rectangle", width: 50, height: 50, x: 0, y: 0 };
test("considera pan, zoom e elementos que atravessam a tela", () => {
  const bounds = viewportBounds({ x: -2000, y: 0 }, 2, { width: 800, height: 600 });
  assert.equal(inViewport(shape, bounds), false);
  assert.equal(inViewport({ ...shape, x: 1000 }, bounds), true);
  assert.equal(inViewport({ ...shape, x: 1600, type: "line", dx: -1000, dy: 10 }, bounds), true);
  const stroke = { ...shape, type: "pencil", points: [0, 0, 1100, 10] };
  assert.equal(inViewport(stroke, bounds), true);
  assert.equal(inViewport({ ...stroke, x: 1800 }, bounds), false);
});

test("expande grupos sem duplicar membros e preserva seleções avulsas", () => {
  const shapes = [shape, { ...shape, id: "b", groupId: "g" }, { ...shape, id: "c", groupId: "g" }];
  assert.deepEqual(expandSelection(shapes, ["a", "b"]), ["a", "b", "c"]);
  assert.deepEqual(expandSelection(shapes, ["b", "c"]), ["b", "c"]);
  assert.deepEqual(expandSelection(shapes, ["a"]), ["a"]);
});
