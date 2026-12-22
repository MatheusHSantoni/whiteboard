import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { MAX_BACKUP_BYTES, MAX_IMAGE_BYTES, type Point, type Shape } from "../types/shapes";

GlobalWorkerOptions.workerSrc = worker;

// As páginas viram fundos independentes. Só insira o conjunto depois de validar
// todas as páginas para permitir desfazer a operação em uma única etapa.
export async function readPdf(file: File, center: Point, available: number, signal: AbortSignal,
  progress: (page: number, total: number) => void) {
  if (file.size > MAX_BACKUP_BYTES) throw new Error("Escolha um PDF de até 50 MiB.");
  const data = await file.arrayBuffer();
  signal.throwIfAborted();
  const job = getDocument({ data, useWasm: false, useSystemFonts: true });
  const cancel = () => { void job.destroy(); };
  signal.addEventListener("abort", cancel, { once: true });
  const canvas = document.createElement("canvas");
  try {
    const pdf = await job.promise;
    const pictures: Shape[] = [];
    const pages = [];
    let y = center.y;
    let bytes = 0;
    for (let number = 1; number <= pdf.numPages; number++) {
      signal.throwIfAborted();
      progress(number, pdf.numPages);
      const page = await pdf.getPage(number);
      const base = page.getViewport({ scale: 1 });
      const size = Math.max(base.width, base.height);
      if (!Number.isFinite(size) || size <= 0) throw new Error("Página com dimensões inválidas.");
      const viewport = page.getViewport({ scale: 1800 / size });
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));
      await page.render({ canvas, viewport, background: "white" }).promise;
      const src = canvas.toDataURL("image/jpeg", 0.9);
      if (!src.startsWith("data:image/jpeg;") || src.length > 4 * Math.ceil(MAX_IMAGE_BYTES / 3)) {
        throw new Error("Não foi possível converter a página " + number + ".");
      }
      const width = canvas.width / 2, height = canvas.height / 2;
      if (number === 1) y -= height / 2;
      const frame = { x: center.x - width / 2, y, width, height };
      const picture: Shape = { id: crypto.randomUUID(), type: "image", src, ...frame, locked: true };
      bytes += JSON.stringify(picture).length + 1;
      if (bytes > available) throw new Error("O quadro passaria de 50 MiB. Divida o PDF ou importe em outro quadro.");
      pictures.push(picture);
      pages.push({ ...frame, imageId: picture.id, name: file.name.replace(/\.pdf$/i, "").slice(0, 45) + " · " + number });
      y += height + 60;
      page.cleanup();
    }
    return { pictures, pages };
  } finally {
    signal.removeEventListener("abort", cancel);
    canvas.width = canvas.height = 0;
    if (!signal.aborted) await job.destroy();
  }
}
