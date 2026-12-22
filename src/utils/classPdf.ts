import type { Layer } from "konva/lib/Layer";

export type Frame = { x: number; y: number; width: number; height: number };

export function downloadPdf(layer: Layer, pages: Frame[], background: string) {
  const copy = layer.clone({ x: 0, y: 0, scaleX: 1, scaleY: 1 });
  const chunks: BlobPart[] = [];
  const offsets = [0];
  let length = 0;
  function write(str: string) {
    chunks.push(str);
    length += str.length;
  }
  function object(id: number, content: string) {
    offsets[id] = length;
    write(id + " 0 obj\n" + content + "\nendobj\n");
  }
  try {
    write("%PDF-1.4\n");
    object(1, "<< /Type /Catalog /Pages 2 0 R >>");
    object(2, "<< /Type /Pages /Count " + pages.length + " /Kids [" +
      pages.map((_, i) => (3 + i * 3) + " 0 R").join(" ") + "] >>");
    pages.forEach((frame, i) => {
      const ratio = Math.min(2, 3000 / Math.max(frame.width, frame.height));
      const canvas = copy.toCanvas({ ...frame, pixelRatio: ratio });
      const ctx = canvas.getContext("2d");
      if (!ctx || !canvas.width || !canvas.height) throw Error("Área de impressão inválida");
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const data = atob(canvas.toDataURL("image/jpeg", 0.94).split(",")[1]);
      const id = 3 + i * 3;
      const w = canvas.width / 2, h = canvas.height / 2;
      object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Img ${id+2} 0 R >> >> /Contents ${id+1} 0 R >>`);
      const paint = `q ${w} 0 0 ${h} 0 0 cm /Img Do Q\n`;
      object(id + 1, `<< /Length ${paint.length} >>\nstream\n${paint}endstream`);
      offsets[id+2] = length;
      write(`${id+2} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /BitsPerComponent 8 /ColorSpace /DeviceRGB /Filter /DCTDecode /Length ${data.length} >>\nstream\n`);
      chunks.push(Uint8Array.from(data, c => c.charCodeAt(0)));
      length += data.length;
      write("\nendstream\nendobj\n");
      canvas.width = 0;
    });
    const start = length;
    write(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
    offsets.slice(1).forEach(n => write(String(n).padStart(10, "0") + " 00000 n \n"));
    write(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob(chunks, {type: "application/pdf"}));
    link.download = "aula.pdf";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  } finally {
    copy.destroy();
  }
}
