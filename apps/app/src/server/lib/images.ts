import { Buffer } from "node:buffer";

/** Image formats that the AI models and every browser can read. */
export type ImageType = "image/png" | "image/jpeg" | "image/webp";

/** An image whose format was read from its content. */
export interface Image {
  content: ArrayBuffer;
  type: ImageType;
}

/** First bytes of each format. WebP also needs `WEBP` after its size. */
const signatures: Record<ImageType, number[]> = {
  "image/png": [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  "image/jpeg": [0xff, 0xd8, 0xff],
  "image/webp": [0x52, 0x49, 0x46, 0x46],
};

/** Finds the format of an image from its content, because its name and its type can lie. */
export function detectImageType(content: ArrayBuffer): ImageType | null {
  const bytes = new Uint8Array(content);
  const types = Object.keys(signatures) as ImageType[];
  const type = types.find((name) => signatures[name].every((byte, i) => bytes[i] === byte));
  if (type !== "image/webp") return type ?? null;
  return new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP" ? type : null;
}

/** Encodes an image so that it can travel inside a request. */
export function toDataUri({ content, type }: Image): string {
  return `data:${type};base64,${Buffer.from(content).toString("base64")}`;
}
