import assert from "node:assert/strict";
import { test } from "node:test";
import { createDrawing, isImportableBoard, isShape, isShapeList } from "../../src/types/shapes.ts";

test("restringe a importação sem bloquear dados antigos na leitura local", () => {
  const box = { id: "r", type: "rectangle", width: 50, height: 30, x: 2, y: 5, diamond: true, groupId: "g" };
  const arrow = { id: "a", type: "arrow", x: 2, y: 5, dx: 50, dy: 30, startTarget: "r" };
  assert.equal(isImportableBoard([arrow, box]), true);
  assert.equal(isImportableBoard([arrow]), false);
  assert.equal(isImportableBoard([{ ...box, width: 1e308 }]), false);
  assert.equal(isShapeList([arrow]), true);
  assert.equal(isShape({ ...box, groupId: "" }), false);
  assert.equal(isShape({ ...box, diamond: 1 }), false);
  assert.equal(isShape({ ...box, locked: "false" }), false);
  assert.equal(isShape({ ...box, noteShape: "oval", minHeight: 200 }), true);
  assert.equal(isShape({ ...box, noteShape: "estrela" }), false);
  assert.equal(isShape({ ...box, minHeight: -1 }), false);
  assert.equal(isShape({ ...arrow, noteShape: "oval" }), false);
});

test("verifica a assinatura da imagem declarada no backup", () => {
  const image = { id: "p", type: "image", x: 1, y: 2, width: 1, height: 1 };
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  assert.equal(isImportableBoard([{ ...image, src: png }]), true);
  assert.equal(isImportableBoard([{ ...image, src: png.replace("png", "jpeg") }]), false);
  assert.equal(isImportableBoard([{ ...image, src: "data:image/png;base64,AAAA" }]), false);
});

test("cria um retângulo ao arrastar para cima e para a esquerda", () => {
  assert.deepEqual(createDrawing("r", "rectangle", { x: 40, y: 50 }, { x: 10, y: 30 }), {
    id: "r", type: "rectangle", x: 10, y: 30, width: 30, height: 20,
  });
});

test("mantém a direção da seta e descarta gestos curtos", () => {
  assert.deepEqual(createDrawing("a", "arrow", { x: 10, y: 20 }, { x: 4, y: 30 }), {
    id: "a", type: "arrow", x: 10, y: 20, dx: -6, dy: 10,
  });
  assert.equal(createDrawing("a", "arrow", { x: 0, y: 0 }, { x: 4, y: 4 }), null);
});

test("cria círculos a partir de um canto e valida as dimensões das formas", () => {
  const circle = createDrawing("c", "circle", { x: 80, y: 90 }, { x: 50, y: 50 });
  assert.deepEqual(circle, { id: "c", type: "circle", x: 60, y: 70, radius: 20 });
  assert.equal(isShape(circle), true);
  assert.equal(isShape({ ...circle, radius: Infinity }), false);

  const rectangle = createDrawing("r", "rectangle", { x: 0, y: 0 }, { x: 40, y: 15 });
  assert.equal(isShape(rectangle), true);
  assert.equal(isShape({ ...rectangle, height: 0 }), false);
  assert.equal(createDrawing("r", "rectangle", { x: 0, y: 0 }, { x: 40, y: 0 }), null);
});

test("rejeita coordenadas inválidas e textos vazios ou longos demais", () => {
  const text = { id: "t", type: "text", x: 1, y: 2 };
  assert.equal(isShape({ ...text, text: "Olá" }), true);
  assert.equal(isShape({ ...text, text: "Olá", color: "#123abc" }), true);
  assert.equal(isShape({ ...text, text: "Olá", color: "invalid" }), false);
  assert.equal(isShape({ ...text, text: "  " }), false);
  assert.equal(isShape({ ...text, text: "x".repeat(501) }), false);
  assert.equal(isShape({ ...text, x: Infinity, text: "Olá" }), false);
});

test("rejeita lacunas nas coordenadas de traços e nas marcações de texto", () => {
  const stroke = { id: "p", type: "pencil", x: 0, y: 0, strokeWidth: 3 };
  const text = { id: "t", type: "text", x: 0, y: 0, text: "Olá" };
  assert.equal(isShape({ ...stroke, points: [0, 1] }), true);
  assert.equal(isShape({ ...stroke, points: Array(2) }), false);
  assert.equal(isShape({ ...text, marks: [{ index: 0, color: "#123abc" }] }), true);
  assert.equal(isShape({ ...text, marks: Array(1) }), false);
});

test("mantém o canto inicial e a proporção do círculo em todas as direções", () => {
  const start = { x: 100, y: 100 };
  for (const dx of [-40, 40]) {
    for (const dy of [-30, 30]) {
      const shape = createDrawing("c", "circle", start, { x: start.x + dx, y: start.y + dy });
      assert.deepEqual(shape, { id: "c", type: "circle", x: start.x + dx / 2, y: start.y + Math.sign(dy) * 20, radius: 20 });
    }
  }
  assert.equal(createDrawing("c", "circle", start, start), null);
});
