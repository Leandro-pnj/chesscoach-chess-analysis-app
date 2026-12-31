import type { RgbaImage } from "./types";

export function imageDataToRgba(image: ImageData): RgbaImage {
  return { width: image.width, height: image.height, data: image.data };
}

function drawToCanvas(
  source: CanvasImageSource,
  width: number,
  height: number,
  maxEdge = 1280
): { canvas: HTMLCanvasElement; image: RgbaImage } {
  // Cap the longest edge: a portrait phone recording is much taller than wide,
  // and limiting only the width would keep multi-megapixel frames at 2 Hz.
  const scale = Math.min(1, maxEdge / Math.max(1, width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas 2D indisponible dans ce navigateur.");
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return { canvas, image: imageDataToRgba(context.getImageData(0, 0, canvas.width, canvas.height)) };
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Lecture du fichier impossible"));
    reader.readAsDataURL(file);
  });
}

export function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Image illisible."));
    image.src = source;
  });
}

export async function imageFromFile(file: File): Promise<{ image: RgbaImage; dataUrl: string; width: number; height: number }> {
  const dataUrl = await fileToDataUrl(file);
  const element = await loadImage(dataUrl);
  const { image } = drawToCanvas(element, element.naturalWidth, element.naturalHeight);
  return { image, dataUrl, width: element.naturalWidth, height: element.naturalHeight };
}

export async function imageFromUrl(url: string): Promise<RgbaImage> {
  const element = await loadImage(url);
  return drawToCanvas(element, element.naturalWidth, element.naturalHeight).image;
}

export function imageFromVideo(video: HTMLVideoElement): RgbaImage {
  return drawToCanvas(video, video.videoWidth, video.videoHeight).image;
}

/** Crop a board region, used to speed up recognition on subsequent frames. */
export function cropImage(image: RgbaImage, x: number, y: number, width: number, height: number): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row += 1) {
    const sourceStart = ((y + row) * image.width + x) * 4;
    data.set(image.data.subarray(sourceStart, sourceStart + width * 4), row * width * 4);
  }
  return { width, height, data };
}
