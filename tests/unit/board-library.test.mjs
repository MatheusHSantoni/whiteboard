import { test } from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import { BoardConflictError, localLibrary, readBackup, serverLibrary } from "../../src/utils/boardLibrary.ts";

const shape = { id: "a", type: "square", x: 0, y: 0, size: 10 };

test("biblioteca local guarda versões e exclui definitivamente da lixeira", async () => {
  const { id } = await localLibrary.create("Aula", [shape]);
  const storage = localLibrary.storage(id);
  await storage.load();
  await storage.save([]);
  const [version] = await localLibrary.versions(id);
  assert.deepEqual(await localLibrary.snapshot(id, version.revision), [shape]);
  await storage.remove();
  assert.deepEqual((await localLibrary.trash()).map(board => board.id), [id]);
  await localLibrary.purge(id);
  assert.deepEqual(await localLibrary.trash(), []);
  assert.deepEqual(await localLibrary.versions(id), []);
  await assert.rejects(localLibrary.restore(id), { name: "AbortError" });
});

test("backup de quadro recusa arquivo de outra versão ou grande demais", async () => {
  const file = (body, size) => ({ size: size ?? body.length, text: async () => body });
  await assert.rejects(readBackup(file(JSON.stringify({ version: 2, shapes: [] }))), /não contém um quadro/);
  await assert.rejects(readBackup(file("{}", 51 * 1024 * 1024)), /limite de 50 MB/);
  assert.deepEqual(await readBackup(file(JSON.stringify({ version: 1, shapes: [shape] }))), [shape]);
});

test("biblioteca do servidor usa revisões, conflitos e exclusão definitiva", async t => {
  const calls = [];
  const replies = [
    { status: 200, body: { shapes: [shape], revision: 3 } },
    { status: 409, body: { error: "Alterado." } },
    { status: 200, body: {} },
    { status: 200, body: { shapes: [{ ...shape, size: -1 }], revision: 1 } },
  ];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push([url, init.method, init.body && JSON.parse(init.body)]);
    const { status, body } = replies.shift();
    return new Response(JSON.stringify(body), { status });
  });
  const storage = serverLibrary.storage("x");
  assert.deepEqual(await storage.load(), [shape]);
  await assert.rejects(storage.save([]), BoardConflictError);
  await serverLibrary.purge("x");
  await assert.rejects(storage.load(), /dados inválidos/);
  assert.deepEqual(calls.slice(1, 3), [
    ["/api/boards/x", "PUT", { shapes: [], revision: 3 }],
    ["/api/boards/x?purge=1", "DELETE", {}],
  ]);
});
