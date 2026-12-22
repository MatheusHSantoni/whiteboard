import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { createReadStream, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { basename, extname, resolve } from "node:path";
import process from "node:process";
import { DatabaseSync } from "node:sqlite";
import { Buffer } from "node:buffer";
import console from "node:console";
import { URL } from "node:url";
import { isShapeList } from "../src/types/shapes.ts";

const { WHITEBOARD_USER, WHITEBOARD_PASSWORD, WHITEBOARD_DB, PORT, HOST } = process.env;
if (!WHITEBOARD_USER || WHITEBOARD_USER.includes(":") || !WHITEBOARD_PASSWORD) {
  throw new Error("Defina WHITEBOARD_USER e WHITEBOARD_PASSWORD para iniciar o servidor.");
}

const dist = resolve("dist");
const index = readFileSync(resolve(dist, "index.html"), "utf8")
  .replace("</head>", '<meta name="whiteboard-storage" content="server"></head>');
const db = new DatabaseSync(WHITEBOARD_DB || "whiteboard.sqlite");
db.exec(`
  CREATE TABLE IF NOT EXISTS boards (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    shapes TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 0
  )
`);
db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS catalog (
    id TEXT PRIMARY KEY REFERENCES boards(id) ON DELETE CASCADE,
    folder TEXT NOT NULL DEFAULT '',
    favorite INTEGER NOT NULL DEFAULT 0 CHECK(favorite IN (0,1)),
    trashed INTEGER NOT NULL DEFAULT 0 CHECK(trashed IN (0,1))
  );
  CREATE TABLE IF NOT EXISTS snapshots (
    id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    saved INTEGER NOT NULL,
    shapes TEXT NOT NULL,
    PRIMARY KEY(id, revision)
  );
  INSERT OR IGNORE INTO catalog(id) SELECT id FROM boards;
  CREATE TRIGGER IF NOT EXISTS catalog_new AFTER INSERT ON boards BEGIN
    INSERT INTO catalog(id) VALUES (NEW.id);
  END;
  CREATE TRIGGER IF NOT EXISTS snapshot_old AFTER UPDATE OF shapes ON boards
  WHEN NOT EXISTS (SELECT 1 FROM snapshots WHERE id=OLD.id AND saved > unixepoch()*1000 - 60000)
  BEGIN
    INSERT INTO snapshots VALUES (OLD.id, OLD.revision, unixepoch()*1000, OLD.shapes);
    DELETE FROM snapshots WHERE id=OLD.id AND revision NOT IN
      (SELECT revision FROM snapshots WHERE id=OLD.id ORDER BY revision DESC LIMIT 5);
  END;
`);
const list = db.prepare("SELECT b.id, name, folder, favorite FROM boards b JOIN catalog USING(id) WHERE trashed=? ORDER BY b.rowid DESC");
const select = db.prepare("SELECT shapes, revision FROM boards JOIN catalog USING(id) WHERE id = ? AND trashed=0");
const insert = db.prepare("INSERT INTO boards (id, name, shapes) VALUES (?, ?, ?)");
const update = db.prepare(
  "UPDATE boards SET shapes = ?, revision = revision + 1 WHERE id = ? AND revision = ? AND id IN (SELECT id FROM catalog WHERE trashed=0)",
);

const hash = (value) => createHash("sha256").update(value).digest();
const authorization = hash("Basic " + Buffer.from(WHITEBOARD_USER + ":" + WHITEBOARD_PASSWORD).toString("base64"));
const mime = {
  ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".svg": "image/svg+xml",
  ".png": "image/png", ".ico": "image/x-icon", ".webp": "image/webp",
  ".ttf": "font/ttf",
};

function json(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

async function readJson(request) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > 50 * 1024 * 1024) {
      request.resume();
      throw new RangeError("Quadro muito grande.");
    }
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function api(request, response, path) {
  const method = request.method;
  if (path === "/api/boards" && method === "GET") return json(response, 200, list.all(0));
  if (path === "/api/boards/trash" && method === "GET") return json(response, 200, list.all(1));
  const history = /^\/api\/boards\/([a-f0-9-]{36})\/history(?:\/(\d+))?$/.exec(path);
  if (history && method === "GET") {
    if (!history[2]) return json(response, 200, db.prepare(
      "SELECT revision, saved FROM snapshots WHERE id=? ORDER BY revision DESC").all(history[1]));
    const row = db.prepare("SELECT shapes FROM snapshots WHERE id=? AND revision=?").get(history[1], Number(history[2]));
    return row ? json(response, 200, JSON.parse(row.shapes)) : json(response, 404, {});
  }

  const match = /^\/api\/boards\/([a-f0-9-]{36})$/.exec(path);
  if (match && method === "GET") {
    const board = select.get(match[1]);
    if (!board) return json(response, 404, { error: "Board não encontrado." });
    let shapes;
    try {
      shapes = JSON.parse(board.shapes);
    } catch {
      throw new Error("JSON inválido no Board armazenado: " + match[1]);
    }
    return json(response, 200, { shapes, revision: board.revision });
  }

  if ((path === "/api/boards" && method === "POST") || (match && ["PUT","DELETE","PATCH"].includes(method))) {
    // The custom header prevents writes from cross-origin HTML forms.
    if (request.headers["x-whiteboard"] !== "1") return json(response, 403, {});
    let data;
    try {
      data = await readJson(request);
    } catch (error) {
      if (error instanceof RangeError) return json(response, 413, { error: "O Board excede 50 MB." });
      if (error instanceof SyntaxError) return json(response, 400, { error: "Não foi possível concluir a operação." });
      throw error;
    }
    if (method === "DELETE" || method === "PATCH") {
      const id = match[1];
      if (method === "DELETE" && !Number.isSafeInteger(data?.revision)) return json(response, 400, {});
      db.exec("BEGIN IMMEDIATE");
      try {
        if (method === "DELETE") {
          if (!db.prepare("UPDATE boards SET revision=revision+1 WHERE id=? AND revision=? AND id IN (SELECT id FROM catalog WHERE trashed=0)").run(id,data.revision).changes) {
            db.exec("ROLLBACK");
            return json(response, 409, { error: "Quadro alterado. Recarregue antes de excluir." });
          }
          db.prepare("UPDATE catalog SET trashed=1 WHERE id=?").run(id);
        } else if (data?.restore === true) {
          db.prepare("UPDATE catalog SET trashed=0 WHERE id=?").run(id);
        } else {
          const { name, folder, favorite } = data ?? {};
          if ((name === undefined && folder === undefined && favorite === undefined) ||
              (name !== undefined && (typeof name !== "string" || !name.trim() || name.length > 100)) ||
              (folder !== undefined && (typeof folder !== "string" || folder.length > 60)) ||
              (favorite !== undefined && typeof favorite !== "boolean")) {
            db.exec("ROLLBACK");
            return json(response, 400, {});
          }
          if (name !== undefined) db.prepare("UPDATE boards SET name=? WHERE id=?").run(name.trim(),id);
          if (folder !== undefined) db.prepare("UPDATE catalog SET folder=? WHERE id=?").run(folder,id);
          if (favorite !== undefined) db.prepare("UPDATE catalog SET favorite=? WHERE id=?").run(Number(favorite),id);
        }
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      return json(response, 200, {});
    }
    if (!isShapeList(data?.shapes)) return json(response, 400, { error: "Board inválido." });
    const shapes = JSON.stringify(data.shapes);
    if (method === "POST") {
      const name = typeof data.name === "string" ? data.name.trim() : "";
      if (!name || name.length > 100) return json(response, 400, { error: "Nome inválido." });
      const id = randomUUID();
      insert.run(id, name, shapes);
      return json(response, 201, { id, name });
    }
    if (!Number.isSafeInteger(data.revision) || data.revision < 0) return json(response, 400, {});
    if (!update.run(shapes, match[1], data.revision).changes) {
      return json(response, 409, { error: "O Board foi alterado em outra aba ou computador." });
    }
    return json(response, 200, { revision: data.revision + 1 });
  }
  return json(response, 404, {});
}

// Janela curta, sem registrar identificadores de conta ou cabeçalhos.
const failures = new Map();
const server = createServer(async (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
  const peer = request.socket.remoteAddress;
  const now = Date.now();
  const recent = failures.get(peer);
  if (recent && recent.until > now && recent.count >= 20) {
    response.writeHead(429, { "Retry-After": Math.ceil((recent.until-now)/1000) });
    return response.end("Aguarde antes de tentar novamente.");
  }
  if (!timingSafeEqual(hash(request.headers.authorization || ""), authorization)) {
    if (request.headers.authorization) {
      const record = recent && recent.until > now ? recent : {count:0, until:now+60000};
      record.count++;
      if (failures.size >= 4096) failures.delete(failures.keys().next().value);
      failures.set(peer, record);
      console.warn("Whiteboard: autenticação recusada", new Date(now).toISOString());
    }
    response.writeHead(401, { "WWW-Authenticate": 'Basic realm="Whiteboard", charset="UTF-8"' });
    return response.end("Entre para acessar seus Boards.");
  }

  try {
    const path = new URL(request.url, "http://localhost").pathname;
    if (path.startsWith("/api/")) return await api(request, response, path);
    if (request.method !== "GET") return response.writeHead(405).end();
    if (path === "/") return response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(index);

    const asset = /^\/(assets\/)?([\w.-]+)$/.exec(path);
    const type = asset && mime[extname(asset[2])];
    if (!type) return response.writeHead(404).end();
    const file = resolve(dist, asset[1] || "", basename(asset[2]));
    if (!statSync(file, { throwIfNoEntry: false })?.isFile()) return response.writeHead(404).end();
    response.writeHead(200, { "Content-Type": type });
    createReadStream(file).on("error", () => response.destroy()).pipe(response);
  } catch (error) {
    console.error(error);
    json(response, 500, { error: "Não foi possível concluir a operação." });
  }
});

server.listen(Number(PORT || 5173), HOST || "127.0.0.1", () => {
  console.log("Whiteboard disponível na porta " + server.address().port);
});
