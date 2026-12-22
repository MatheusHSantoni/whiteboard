import { test } from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import { createLocalBoard, deleteLocalBoard, listTrash, loadBoard, recoverBoard, revisionStorage, versions } from "../../src/utils/storage.ts";

async function saveBoard(shapes, id) {
  const board = revisionStorage(id, () => new Error("conflito"));
  await board.load();
  await board.save(shapes);
}

test("mantém versão anterior e recupera o conteúdo da lixeira", async () => {
  const shape = { id: "a", type: "square", x: 10, y: 10, size: 20 };
  const { id } = await createLocalBoard("Aula", [shape]);
  await saveBoard([],id);
  const [copy] = await versions(id);
  assert.deepEqual(await loadBoard("copy:" + id + ":" + copy.revision), [shape]);
  await saveBoard([shape],id);
  await deleteLocalBoard(id);
  assert.equal((await listTrash())[0].id,id);
  await recoverBoard(id);
  assert.deepEqual(await loadBoard(id),[shape]);
  assert.deepEqual(await listTrash(),[]);
});
