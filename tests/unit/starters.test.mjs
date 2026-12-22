import { test } from "node:test";
import assert from "node:assert/strict";
import { starter } from "../../src/utils/starters.ts";
import { isImportableBoard } from "../../src/types/shapes.ts";
import { toggleChecklistItem } from "../../src/utils/checklist.ts";

test("modelo de arquitetura contém três grupos e duas ligações válidas", () => {
  const shapes = starter("dev");
  assert.ok(isImportableBoard(shapes));
  const cards = shapes.filter(s => s.type === "rectangle");
  const arrows = shapes.filter(s => s.type === "arrow");
  assert.equal(cards.length, 3);
  assert.equal(arrows.length, 2);
  arrows.forEach((a, i) => {
    assert.equal(a.startTarget, cards[i].id);
    assert.equal(a.endTarget, cards[i+1].id);
  });
});
test("modelo QA oferece tarefas editáveis e não altera o quadro em branco", () => {
  const shapes = starter("qa");
  assert.ok(isImportableBoard(shapes));
  const tasks = shapes.find(s => s.text?.startsWith("☐"));
  assert.match(toggleChecklistItem(tasks.text, 0), /^☑/);
  assert.deepEqual(starter(""), []);
});
