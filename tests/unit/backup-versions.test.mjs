import { test } from "node:test";
import { Blob } from "node:buffer";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import { archiveBackup, archiveDue, backupDates, clearBackups, loadBackup, createLocalBoard, listLocalBoards, updateLocalBoard } from "../../src/utils/storage.ts";

test("alterações simultâneas de campos diferentes preservam os demais metadados", async () => {
  const { id } = await createLocalBoard("Aula", []);
  await Promise.all([updateLocalBoard(id, { name: "Revisão" }), updateLocalBoard(id, { favorite: true }), updateLocalBoard(id, { folder: "Matemática" })]);
  assert.deepEqual((await listLocalBoards()).find(b => b.id === id), { id, name: "Revisão", folder: "Matemática", favorite: true });
});

test("backup preserva as três últimas cópias e permite limpá-las", async t => {
  let time = 10000;
  t.mock.method(Date, "now", () => time);
  for (let i = 1; i <= 4; i++) {
    time++;
    await archiveBackup(new Blob([String(i)]));
  }
  assert.deepEqual(await backupDates(), [10004, 10003, 10002]);
  assert.equal(await (await loadBackup(10002)).text(), "2");
  await clearBackups();
  assert.deepEqual(await backupDates(), []);
});

test("cópia interna do backup automático ocorre no máximo a cada 10 minutos", async t => {
  let time = 1_000_000;
  t.mock.method(Date, "now", () => time);
  await clearBackups();
  assert.equal(await archiveDue(), true);
  await archiveBackup(new Blob(["1"]));
  time += 9 * 60_000;
  assert.equal(await archiveDue(), false);
  time += 60_000;
  assert.equal(await archiveDue(), true);
});
