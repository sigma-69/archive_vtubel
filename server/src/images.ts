import sharp from "sharp";
import { ApiError } from "./errors.js";

const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp"]);
const MAX_INPUT_PIXELS = 40_000_000;
const ORIGINAL_MAX_EDGE = 4096;
const DISPLAY_MAX_EDGE = 2400;
const THUMB_EDGE = 720;

export interface ProcessedImage {
  full: Buffer;
  thumb: Buffer;
  original?: Buffer;
  width: number;
  height: number;
  totalBytes: number;
}

export interface ProcessImageOptions {
  /** Also produce a near-lossless archival variant (up to 4K) for high-fidelity downloads. */
  includeOriginal?: boolean;
}

const INVALID = () =>
  new ApiError(400, "invalid_image", "Ảnh không hợp lệ. Chỉ nhận JPG, PNG hoặc WebP đúng định dạng.");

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
 * Never trusts the client: format is detected from the bytes, color space is normalized
 * to sRGB (preventing washed-out Display P3 / Adobe RGB exports), EXIF/GPS metadata and
 * appended polyglot payloads are stripped, and optimized WebP variants are produced.
 */
export async function processImage(
  input: Buffer,
  opts: ProcessImageOptions = {}
): Promise<ProcessedImage> {
  await acquire();
  try {
    return await decodeAndReencode(input, opts);
  } finally {
    release();
  }
}

async function decodeAndReencode(
  input: Buffer,
  opts: ProcessImageOptions
): Promise<ProcessedImage> {
  const options = { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" as const };
  try {
    const meta = await sharp(input, options).metadata();
    if (!meta.format || !ALLOWED_FORMATS.has(meta.format)) throw INVALID();
    if (!meta.width || !meta.height) throw INVALID();
    if (meta.width < 32 || meta.height < 32) throw INVALID();
    if (meta.width * meta.height > MAX_INPUT_PIXELS) throw INVALID();
    if ((meta.pages ?? 1) > 1) throw INVALID();

    const basePipeline = () => sharp(input, options).rotate().toColorspace("srgb");

    let original: Buffer | undefined;
    let width: number;
    let height: number;

    if (opts.includeOriginal) {
      const arch = await basePipeline()
        .resize({
          width: ORIGINAL_MAX_EDGE,
          height: ORIGINAL_MAX_EDGE,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ nearLossless: true, quality: 95, effort: 4 })
        .toBuffer({ resolveWithObject: true });
      original = arch.data;
      width = arch.info.width;
      height = arch.info.height;
    } else {
      width = 0;
      height = 0;
    }

    const full = await basePipeline()
      .resize({
        width: DISPLAY_MAX_EDGE,
        height: DISPLAY_MAX_EDGE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 92, smartSubsample: true, effort: 4 })
      .toBuffer({ resolveWithObject: true });

    if (!opts.includeOriginal) {
      width = full.info.width;
      height = full.info.height;
    }

    const thumb = await sharp(full.data)
      .resize({ width: THUMB_EDGE, height: THUMB_EDGE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82, smartSubsample: true, effort: 4 })
      .toBuffer();

    const totalBytes = full.data.length + thumb.length + (original?.length ?? 0);

    return { full: full.data, thumb, original, width, height, totalBytes };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw INVALID();
  }
}
