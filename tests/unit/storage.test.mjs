import assert from "node:assert/strict";
import { test } from "node:test";
import "fake-indexeddb/auto";
import { listTrash, recoverBoard, updateLocalBoard, importBoards, snapshotBoards, revisionStorage } from "../../src/utils/storage.ts";
import { createLocalBoard, deleteLocalBoard, listLocalBoards, loadBoard } from "../../src/utils/storage.ts";

async function saveBoard(shapes, id = "default") {
  const board = revisionStorage(id, () => new Error("conflito"));
  await board.load();
  await board.save(shapes);
}

// Simula dados gravados por versões antigas, sem passar pela validação.
function writeRaw(key, value) {
  return new Promise((resolve, reject) => {
    const open = globalThis.indexedDB.open("whiteboard", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("boards");
    open.onsuccess = () => {
      const transaction = open.result.transaction("boards", "readwrite");
      transaction.objectStore("boards").put(value, key);
      transaction.oncomplete = () => { open.result.close(); resolve(); };
      transaction.onerror = () => reject(transaction.error);
    };
  });
}

test("carrega um quadro vazio e persiste a versão mais recente", async () => {
  assert.deepEqual(await loadBoard(), []);
  const shape = { id: "s", type: "square", x: 10, y: 20, size: 40 };
  await saveBoard([shape]);
  assert.deepEqual(await loadBoard(), [shape]);
  const movedShape = { ...shape, x: 25 };
  await saveBoard([movedShape]);
  assert.deepEqual(await loadBoard(), [movedShape]);
});

test("recusa salvar e rejeita carregar forma inválida ou identificador duplicado", async () => {
  const shape = { id: "s", type: "square", x: 10, y: 20, size: 40 };
  await assert.rejects(saveBoard([{ ...shape, size: -1 }]), /não foi salvo/);
  await assert.rejects(saveBoard([shape, shape]), /não foi salvo/);
  assert.deepEqual(await loadBoard(), [{ ...shape, x: 25 }]);
  await writeRaw("default", [shape, shape]);
  await assert.rejects(loadBoard(), /dados inválidos/);
  await assert.rejects(revisionStorage("default", Error).load(), /inválido/);
  await writeRaw("default", [shape]);
});

test("lista o Board existente e salva cada novo Board separadamente", async () => {
  const legacyShape = { id: "legacy", type: "square", x: 10, y: 20, size: 40 };
  const importedShape = { ...legacyShape, id: "imported" };
  await saveBoard([legacyShape]);

  const [blank, imported] = await Promise.all([
    createLocalBoard("Projeto novo", []),
    createLocalBoard("Projeto importado", [importedShape]),
  ]);

  const [main, ...others] = await listLocalBoards();
  assert.deepEqual(main, { id: "default", name: "Board principal" });
  assert.equal(others.length, 2);
  assert.deepEqual(new Set(others.map(({ id }) => id)), new Set([blank.id, imported.id]));
  assert.deepEqual(await loadBoard(blank.id), []);
  await saveBoard([legacyShape], blank.id);
  assert.deepEqual(await loadBoard(imported.id), [importedShape]);
  assert.deepEqual(await loadBoard(), [legacyShape]);

  await deleteLocalBoard(blank.id);
  await deleteLocalBoard(main.id);
  assert.deepEqual(await listLocalBoards(), [imported]);
  assert.deepEqual(await loadBoard(), []);
  assert.deepEqual(await loadBoard(blank.id), []);
  await assert.rejects(saveBoard([legacyShape], main.id), /conflito/);
  await assert.rejects(saveBoard([legacyShape], blank.id), /conflito/);
  assert.deepEqual(await loadBoard(imported.id), [importedShape]);

  await deleteLocalBoard(imported.id);
  assert.deepEqual(await listLocalBoards(), []);
  await recoverBoard(main.id);
  assert.deepEqual(await loadBoard(), [legacyShape]);
  await assert.rejects(updateLocalBoard(main.id, { name: " " }), /Nome inválido/);
  await updateLocalBoard(main.id, { name: " Principal " });
  assert.deepEqual(await listLocalBoards(), [{ id: "default", name: "Principal" }]);
  await recoverBoard(imported.id, true);
  assert.deepEqual(await listTrash(), [blank]);
  const copies = await snapshotBoards();
  assert.deepEqual(copies, [{ name: "Principal", shapes: [legacyShape] }]);
  const [copy] = await importBoards(copies);
  assert.notEqual(copy.id, main.id);
  assert.deepEqual(await loadBoard(copy.id), [legacyShape]);
  await assert.rejects(importBoards([...copies, { name: "", shapes: [] }]));
  assert.equal((await listLocalBoards()).length, 2);
});

test("bloqueia gravação de uma versão antiga inclusive após recuperar da lixeira", async () => {
  const { id } = await createLocalBoard("Conflito", []);
  const tab = () => revisionStorage(id, () => new Error("conflito"));
  const a = tab();
  const b = tab();
  await Promise.all([a.load(), b.load()]);
  const edited = [{ id: "s", type: "square", x: 10, y: 20, size: 40 }];
  await a.save(edited);
  await assert.rejects(b.save([]), /conflito/);
  assert.deepEqual(await b.load(), edited);
  await deleteLocalBoard(id);
  await recoverBoard(id);
  await assert.rejects(a.save([]), /conflito/);
  assert.deepEqual(await loadBoard(id), edited);
});
