import { hasImageSignature, IMAGE_TYPES, MAX_IMAGE_BYTES, type Shape } from "../types/shapes.ts";

const MAX_PIXELS = 24_000_000;

async function decodeImage(src: string) {
  if (!hasImageSignature(src)) throw new Error("Formato de imagem inválido.");
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("Não foi possível abrir a imagem."));
    image.src = src;
  });
  const { naturalWidth: width, naturalHeight: height } = image;
  if (!width || !height || width * height > MAX_PIXELS) {
    throw new Error("Escolha uma imagem de até 24 megapixels.");
  }
  try {
    await image.decode();
  } catch {
    throw new Error("Não foi possível abrir a imagem.");
  }
  return image;
}

export async function validateBoardImages(shapes: Shape[]) {
  const checked = new Set<string>();
  for (const shape of shapes) {
    if (shape.type !== "image" || checked.has(shape.src)) continue;
    await decodeImage(shape.src);
    checked.add(shape.src);
  }
}

export async function readBoardImage(file: File): Promise<Extract<Shape, { type: "image" }>> {
  if (!IMAGE_TYPES.includes(file.type)) throw new Error("Escolha uma imagem PNG, JPEG ou WebP.");
  if (file.size > MAX_IMAGE_BYTES) throw new Error("A imagem deve ter até 5 MB.");

  const src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    reader.readAsDataURL(file);
  });

  const image = await decodeImage(src);

  const scale = Math.min(1, 320 / Math.max(image.naturalWidth, image.naturalHeight));
  return {
    id: crypto.randomUUID(), type: "image", x: 32, y: 32, src,
    width: Math.max(1, Math.round(image.naturalWidth * scale)),
    height: Math.max(1, Math.round(image.naturalHeight * scale)),
  };
}
