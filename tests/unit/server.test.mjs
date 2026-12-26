import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Buffer } from "node:buffer";
import process from "node:process";

const serverFile = fileURLToPath(new URL("../../server/index.mjs", import.meta.url));
const auth = "Basic " + Buffer.from("prof:segredo").toString("base64");
const shape = { id: "a", type: "square", x: 0, y: 0, size: 10 };
let child, base, folder;

before(async () => {
  // O servidor lê dist/ do diretório atual, então usamos uma pasta temporária isolada.
  folder = mkdtempSync(join(tmpdir(), "whiteboard-server-"));
  mkdirSync(join(folder, "dist"));
  writeFileSync(join(folder, "dist", "index.html"), "<html><head></head><body></body></html>");
  writeFileSync(join(folder, "dist", "manifest.webmanifest"), "{}");
  child = spawn(process.execPath, [serverFile], {
    cwd: folder,
    env: { ...process.env, BBOARD_USER: "prof", BBOARD_PASSWORD: "segredo", TRUST_PROXY: "1",
      BBOARD_DB: join(folder, "test.sqlite"), PORT: "0", HOST: "127.0.0.1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const port = await new Promise((resolve, reject) => {
    let output = "";
    child.stdout.on("data", chunk => {
      output += chunk;
      const match = /porta (\d+)/.exec(output);
      if (match) resolve(match[1]);
    });
    child.stderr.on("data", chunk => { output += chunk; });
    child.once("exit", code => reject(new Error("Servidor encerrou (" + code + "): " + output)));
  });
  base = "http://127.0.0.1:" + port;
});

after(async () => {
  if (child.exitCode === null) {
    const exited = new Promise(resolve => child.once("exit", resolve));
    child.kill();
    await exited;
  }
  rmSync(folder, { recursive: true, force: true });
});

const call = (path, { method = "GET", body, headers = {} } = {}) => fetch(base + path, {
  method,
  headers: { Authorization: auth, ...(body !== undefined && { "Content-Type": "application/json", "X-Bboard": "1" }), ...headers },
  body: body === undefined ? undefined : JSON.stringify(body),
});

test("exige autenticação e envia cabeçalhos de segurança", async () => {
  const anonymous = await fetch(base + "/");
  assert.equal(anonymous.status, 401);
  assert.equal(anonymous.headers.get("referrer-policy"), "no-referrer");
  assert.match(anonymous.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.equal((await call("/", { headers: { Authorization: "Basic eDp5" } })).status, 401);
  const page = await call("/", { headers: { "X-Forwarded-Proto": "https" } });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /whiteboard-storage/);
  assert.match(page.headers.get("strict-transport-security"), /max-age/);
});

test("serve o manifesto com o tipo correto", async () => {
  const response = await call("/manifest.webmanifest");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/manifest+json");
});

test("valida formas, controla revisões e só exclui definitivamente da lixeira", async () => {
  const { id } = await (await call("/api/boards", { method: "POST", body: { name: "Aula", shapes: [shape] } })).json();
  assert.equal((await call("/api/boards/" + id, { method: "PUT", body: { shapes: [{ ...shape, size: -1 }], revision: 0 } })).status, 400);
  assert.equal((await call("/api/boards/" + id, { method: "PUT", body: { shapes: [], revision: 0 } })).status, 200);
  assert.equal((await call("/api/boards/" + id, { method: "PUT", body: { shapes: [shape], revision: 0 } })).status, 409);
  assert.equal((await call("/api/boards/" + id + "?purge=1", { method: "DELETE", body: {} })).status, 404);
  assert.equal((await call("/api/boards/" + id, { method: "DELETE", body: { revision: 1 } })).status, 200);
  assert.deepEqual((await (await call("/api/boards/trash")).json()).map(board => board.id), [id]);
  assert.equal((await call("/api/boards/" + id + "?purge=1", { method: "DELETE", body: {} })).status, 200);
  assert.deepEqual(await (await call("/api/boards/trash")).json(), []);
  assert.deepEqual(await (await call("/api/boards/" + id + "/history")).json(), []);
  assert.equal((await call("/api/boards/" + id, { method: "PATCH", body: { restore: true } })).status, 200);
  assert.equal((await call("/api/boards/" + id)).status, 404);
});

test("bloqueia o endereço após 20 senhas erradas sem afetar outros clientes", async () => {
  const attacker = { "X-Forwarded-For": "203.0.113.9, 10.0.0.1" };
  for (let i = 0; i < 20; i++) {
    assert.equal((await call("/", { headers: { ...attacker, Authorization: "Basic eDp5" } })).status, 401);
  }
  assert.equal((await call("/", { headers: attacker })).status, 429);
  assert.equal((await call("/", { headers: { "X-Forwarded-For": "198.51.100.7" } })).status, 200);
});


test("exige cabeçalho da aplicação em escritas e mantém compatibilidade com versões antigas", async () => {
  const body = { name: "Compatibilidade", shapes: [] };
  assert.equal((await call("/api/boards", { method: "POST", body, headers: { "X-Bboard": "0" } })).status, 403);
  const compatible = await call("/api/boards", { method: "POST", body, headers: {
    "X-Bboard": "0", "X-Whiteboard": "1",
  } });
  assert.equal(compatible.status, 201);
});
