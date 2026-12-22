import { test } from "node:test";
import assert from "node:assert/strict";
import { readBoardImage, validateBoardImages } from "../../src/utils/boardImage.ts";

test("recusa tipos e tamanhos de imagem fora do limite antes de decodificar", async () => {
  await assert.rejects(readBoardImage({ type: "image/gif", size: 10 }), /PNG, JPEG ou WebP/);
  await assert.rejects(readBoardImage({ type: "image/png", size: 5 * 1024 * 1024 + 1 }), /até 5 MB/);
});

test("valida a assinatura das imagens do quadro", async () => {
  await validateBoardImages([{ id: "s", type: "square", x: 0, y: 0, size: 10 }]);
  const image = { id: "i", type: "image", x: 0, y: 0, width: 1, height: 1 };
  await assert.rejects(validateBoardImages([{ ...image, src: "data:image/png;base64,AAAA" }]), /Formato de imagem inválido/);
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  await assert.rejects(validateBoardImages([{ ...image, src: png.replace("image/png", "image/jpeg") }]), /Formato de imagem inválido/);
});
