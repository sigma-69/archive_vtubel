import sharp from "sharp";
import { ApiError } from "./errors.js";

const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp"]);
const MAX_INPUT_PIXELS = 40_000_000;
const MAX_LONG_EDGE = 3840;
const THUMB_EDGE = 720;

export interface ProcessedImage {
  full: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
}

const INVALID = () =>
  new ApiError(400, "invalid_image", "Ảnh không hợp lệ. Chỉ nhận JPG, PNG hoặc WebP tối đa 12MB.");

// Bound CPU/RAM: at most N images are decoded at once, the rest wait in a short queue.
const MAX_CONCURRENT = 3;
const MAX_QUEUE = 16;
let active = 0;
const waiters: Array<() => void> = [];

async function acquire(): Promise<void> {
  if (active < MAX_CONCURRENT) {
    active++;
    return;
  }
  if (waiters.length >= MAX_QUEUE) {
    throw new ApiError(503, "busy", "Hệ thống đang xử lý nhiều ảnh, hãy thử lại sau giây lát.");
  }
  await new Promise<void>((resolve) => waiters.push(resolve));
}

function release(): void {
  const next = waiters.shift();
  if (next) next();
  else active--;
}

/**
 * Never trusts the client: format is detected from the bytes, then the image is fully
 * decoded and re-encoded to WebP, which strips EXIF/GPS/ICC metadata and destroys any
 * appended payloads (polyglot files, embedded scripts, etc.).
 */
export async function processImage(input: Buffer): Promise<ProcessedImage> {
  await acquire();
  try {
    return await decodeAndReencode(input);
  } finally {
    release();
  }
}

async function decodeAndReencode(input: Buffer): Promise<ProcessedImage> {
  const options = { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" as const };
  try {
    const meta = await sharp(input, options).metadata();
    if (!meta.format || !ALLOWED_FORMATS.has(meta.format)) throw INVALID();
    if (!meta.width || !meta.height) throw INVALID();
    if (meta.width < 32 || meta.height < 32) throw INVALID();
    if (meta.width * meta.height > MAX_INPUT_PIXELS) throw INVALID();
    if ((meta.pages ?? 1) > 1) throw INVALID();

    const full = await sharp(input, options)
      .rotate()
      .resize({ width: MAX_LONG_EDGE, height: MAX_LONG_EDGE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 90 })
      .toBuffer({ resolveWithObject: true });

    const thumb = await sharp(full.data)
      .resize({ width: THUMB_EDGE, height: THUMB_EDGE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();

    return { full: full.data, thumb, width: full.info.width, height: full.info.height };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw INVALID();
  }
}
