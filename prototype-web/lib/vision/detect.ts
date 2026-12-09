import type { BoardRect, RgbaImage } from "./types";

type Rgb = [number, number, number];

interface Component {
  area: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface BoardScore {
  colorFraction: number;
  parityFraction: number;
  density: number;
  score: number;
}

const COARSE_STEP = 4;
const COLOR_TOLERANCE = 30;

function colorDistance(a: Rgb, b: Rgb): number {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
}

function pixel(image: RgbaImage, x: number, y: number): Rgb {
  const px = Math.max(0, Math.min(image.width - 1, Math.round(x)));
  const py = Math.max(0, Math.min(image.height - 1, Math.round(y)));
  const index = (py * image.width + px) * 4;
  return [image.data[index], image.data[index + 1], image.data[index + 2]];
}

function matches(color: Rgb, target: Rgb, tolerance: number): boolean {
  return (
    Math.abs(color[0] - target[0]) <= tolerance &&
    Math.abs(color[1] - target[1]) <= tolerance &&
    Math.abs(color[2] - target[2]) <= tolerance
  );
}

function luminance(color: Rgb): number {
  return color[0] + color[1] + color[2];
}

function topColors(image: RgbaImage, step: number, count: number): { color: Rgb; pixels: number }[] {
  const buckets = new Map<number, number>();
  for (let y = 0; y < image.height; y += step) {
    for (let x = 0; x < image.width; x += step) {
      const index = (y * image.width + x) * 4;
      const r = image.data[index] >> 3;
      const g = image.data[index + 1] >> 3;
      const b = image.data[index + 2] >> 3;
      const key = (r << 10) | (g << 5) | b;
      buckets.set(key, (buckets.get(key) ?? 0) + 1);
    }
  }
  return [...buckets.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([key, pixels]) => ({
      color: [((key >> 10) & 31) << 3, ((key >> 5) & 31) << 3, (key & 31) << 3] as Rgb,
      pixels,
    }));
}

/**
 * Bridge the thin grid lines and anti-aliased square borders drawn between
 * squares. Without dilation, the two square colours form a grid of
 * disconnected single squares and no component can cover the whole board.
 * Separable dilation keeps this cheap enough for a 2 Hz live capture.
 */
function dilate(mask: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  if (radius <= 0) return mask;
  const horizontal = new Uint8Array(mask.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!mask[y * width + x]) continue;
      const from = Math.max(0, x - radius);
      const to = Math.min(width - 1, x + radius);
      for (let nx = from; nx <= to; nx += 1) horizontal[y * width + nx] = 1;
    }
  }
  const out = new Uint8Array(mask.length);
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) {
      if (!horizontal[y * width + x]) continue;
      const from = Math.max(0, y - radius);
      const to = Math.min(height - 1, y + radius);
      for (let ny = from; ny <= to; ny += 1) out[ny * width + x] = 1;
    }
  }
  return out;
}

function connectedComponents(mask: Uint8Array, width: number, height: number): Component[] {
  const seen = new Uint8Array(mask.length);
  const stack: number[] = [];
  const components: Component[] = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const start = y * width + x;
      if (!mask[start] || seen[start]) continue;
      seen[start] = 1;
      stack.length = 0;
      stack.push(start);
      let area = 0;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      while (stack.length) {
        const current = stack.pop() as number;
        const cx = current % width;
        const cy = (current / width) | 0;
        area += 1;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        if (cx > 0) {
          const next = current - 1;
          if (mask[next] && !seen[next]) {
            seen[next] = 1;
            stack.push(next);
          }
        }
        if (cx + 1 < width) {
          const next = current + 1;
          if (mask[next] && !seen[next]) {
            seen[next] = 1;
            stack.push(next);
          }
        }
        if (cy > 0) {
          const next = current - width;
          if (mask[next] && !seen[next]) {
            seen[next] = 1;
            stack.push(next);
          }
        }
        if (cy + 1 < height) {
          const next = current + width;
          if (mask[next] && !seen[next]) {
            seen[next] = 1;
            stack.push(next);
          }
        }
      }
      // Ignore tiny speckles; a real board component is much larger.
      if (area >= 60) components.push({ area, minX, minY, maxX, maxY });
    }
  }
  return components;
}

/**
 * Validate a candidate rectangle as a chessboard: sample the border of every
 * square, check that the two square colours cover the grid, and that they
 * alternate. A UI region made of the same two colours has no such parity.
 */
function scoreBoard(image: RgbaImage, rect: BoardRect, tolerance = 36): BoardScore {
  const light = luminance(rect.light) >= luminance(rect.dark) ? rect.light : rect.dark;
  const dark = luminance(rect.light) >= luminance(rect.dark) ? rect.dark : rect.light;
  const cell = rect.size / 8;
  let colorSquares = 0;
  let normal = 0;
  let inverted = 0;
  let matched = 0;
  let total = 0;
  const offsets: [number, number][] = [
    [0.06, 0.06],
    [0.94, 0.06],
    [0.06, 0.94],
    [0.94, 0.94],
    [0.5, 0.06],
    [0.5, 0.94],
    [0.06, 0.5],
    [0.94, 0.5],
  ];
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      let lightHits = 0;
      let darkHits = 0;
      for (const [ox, oy] of offsets) {
        const color = pixel(image, rect.x + (col + ox) * cell, rect.y + (row + oy) * cell);
        total += 1;
        if (matches(color, light, tolerance)) {
          lightHits += 1;
          matched += 1;
        } else if (matches(color, dark, tolerance)) {
          darkHits += 1;
          matched += 1;
        }
      }
      if (lightHits + darkHits >= 2) {
        colorSquares += 1;
        const isLight = lightHits >= darkHits;
        const expectedLight = (row + col) % 2 === 0;
        if (isLight === expectedLight) normal += 1;
        else inverted += 1;
      }
    }
  }
  const colorFraction = colorSquares / 64;
  const parityFraction = Math.max(normal, inverted) / 64;
  const density = total ? matched / total : 0;
  return {
    colorFraction,
    parityFraction,
    density,
    score: colorFraction * parityFraction * density,
  };
}

/**
 * Refine a coarse candidate with projection profiles. The board is a solid
 * run of square-coloured columns/rows; outside it the count collapses. This
 * finds the true outer edge instead of an interior grid line.
 */
function refineEdges(image: RgbaImage, rect: BoardRect): BoardRect {
  const pad = Math.max(12, Math.round(rect.size * 0.06));
  const left = Math.max(0, rect.x - pad);
  const right = Math.min(image.width - 1, rect.x + rect.size + pad);
  const top = Math.max(0, rect.y - pad);
  const bottom = Math.min(image.height - 1, rect.y + rect.size + pad);
  const colors: [Rgb, Rgb] = [rect.light, rect.dark];

  const columnCounts = new Map<number, number>();
  for (let x = left; x <= right; x += 1) {
    let count = 0;
    for (let y = top; y <= bottom; y += 2) {
      const color = pixel(image, x, y);
      if (matches(color, colors[0], 38) || matches(color, colors[1], 38)) count += 1;
    }
    columnCounts.set(x, count);
  }
  const rowCounts = new Map<number, number>();
  for (let y = top; y <= bottom; y += 1) {
    let count = 0;
    for (let x = left; x <= right; x += 2) {
      const color = pixel(image, x, y);
      if (matches(color, colors[0], 38) || matches(color, colors[1], 38)) count += 1;
    }
    rowCounts.set(y, count);
  }

  const columnThreshold = Math.max(4, Math.round((bottom - top) / 2 / 4));
  const rowThreshold = Math.max(4, Math.round((right - left) / 2 / 4));
  let edgeLeft = left;
  let edgeRight = right;
  for (let x = left; x <= right; x += 1) {
    if ((columnCounts.get(x) ?? 0) >= columnThreshold) {
      edgeLeft = x;
      break;
    }
  }
  for (let x = right; x >= left; x -= 1) {
    if ((columnCounts.get(x) ?? 0) >= columnThreshold) {
      edgeRight = x;
      break;
    }
  }
  let edgeTop = top;
  let edgeBottom = bottom;
  for (let y = top; y <= bottom; y += 1) {
    if ((rowCounts.get(y) ?? 0) >= rowThreshold) {
      edgeTop = y;
      break;
    }
  }
  for (let y = bottom; y >= top; y -= 1) {
    if ((rowCounts.get(y) ?? 0) >= rowThreshold) {
      edgeBottom = y;
      break;
    }
  }

  const width = edgeRight - edgeLeft + 1;
  const height = edgeBottom - edgeTop + 1;
  if (width < 120 || height < 120) return rect;
  const size = Math.min(width, height);
  return {
    x: Math.round(edgeLeft + (width - size) / 2),
    y: Math.round(edgeTop + (height - size) / 2),
    size,
    light: rect.light,
    dark: rect.dark,
  };
}

/**
 * A component may include UI elements that share a square colour (an avatar,
 * a white panel, an evaluation bar). Search the largest square inside its
 * bounding box, from the biggest possible size downwards, and stop at the
 * first size that validates as a checkerboard. This is much cheaper than a
 * full-image sliding window and recovers the board from a merged component.
 */
function searchBoard(
  image: RgbaImage,
  box: { x: number; y: number; width: number; height: number },
  light: Rgb,
  dark: Rgb
): BoardRect | null {
  const maxSize = Math.min(box.width, box.height);
  const minSize = Math.max(140, Math.round(maxSize * 0.7));
  const fractions = [0, 0.5, 1];
  for (let size = maxSize; size >= minSize; size -= 4) {
    const extraX = box.width - size;
    const extraY = box.height - size;
    for (const fy of fractions) {
      for (const fx of fractions) {
        const candidate: BoardRect = {
          x: Math.round(box.x + extraX * fx),
          y: Math.round(box.y + extraY * fy),
          size,
          light: [...light] as [number, number, number],
          dark: [...dark] as [number, number, number],
        };
        const score = scoreBoard(image, candidate, 36);
        if (score.colorFraction < 0.8 || score.parityFraction < 0.8) continue;
        const refined = refineEdges(image, candidate);
        const final = scoreBoard(image, refined, 36);
        if (final.colorFraction >= 0.8 && final.parityFraction >= 0.8) return refined;
      }
    }
  }
  return null;
}

/**
 * Detect the largest square-ish checkerboard made of two dominant colours.
 *
 * It is deliberately dependency-free: no OpenCV, no network. The coarse pass
 * runs on a downsampled copy; every candidate is then validated by sampling
 * the 8x8 grid, so a large UI block made of two colours cannot win over the
 * board. Edges are refined at full resolution for pixel-accurate segmentation.
 */
export function detectBoard(image: RgbaImage, previous?: BoardRect | null): BoardRect | null {
  if (previous) {
    const check = scoreBoard(image, previous, 42);
    if (check.colorFraction > 0.65 && check.parityFraction > 0.75) return previous;
  }

  const colors = topColors(image, COARSE_STEP, 14);
  // A chessboard has roughly as many light squares as dark squares. This
  // ratio rejects pairs such as "background + one square colour" and keeps
  // the search focused on the real board colours.
  const pairs: { i: number; j: number; weight: number }[] = [];
  for (let i = 0; i < colors.length; i += 1) {
    for (let j = i + 1; j < colors.length; j += 1) {
      if (colorDistance(colors[i].color, colors[j].color) < 55) continue;
      const smallest = Math.min(colors[i].pixels, colors[j].pixels);
      const largest = Math.max(colors[i].pixels, colors[j].pixels);
      if (smallest < 60 || smallest / largest < 0.35) continue;
      pairs.push({ i, j, weight: smallest });
    }
  }
  pairs.sort((a, b) => b.weight - a.weight);
  let best: { rect: BoardRect; score: number } | null = null;
  for (const pair of pairs.slice(0, 16)) {
    const first = colors[pair.i].color;
      const second = colors[pair.j].color;
      const width = Math.floor(image.width / COARSE_STEP);
      const height = Math.floor(image.height / COARSE_STEP);
      const mask = new Uint8Array(width * height);
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const color = pixel(image, x * COARSE_STEP, y * COARSE_STEP);
          if (matches(color, first, COLOR_TOLERANCE) || matches(color, second, COLOR_TOLERANCE)) {
            mask[y * width + x] = 1;
          }
        }
      }
      const dilated = dilate(mask, width, height, 2);
      const components = connectedComponents(dilated, width, height)
        .sort((a, b) => b.area - a.area)
        .slice(0, 6);
      const light = luminance(first) >= luminance(second) ? first : second;
      const dark = luminance(first) >= luminance(second) ? second : first;
      for (const component of components) {
        const coarseWidth = (component.maxX - component.minX + 1) * COARSE_STEP;
        const coarseHeight = (component.maxY - component.minY + 1) * COARSE_STEP;
        if (coarseWidth < 140 || coarseHeight < 140) continue;
        const ratio = Math.min(coarseWidth, coarseHeight) / Math.max(coarseWidth, coarseHeight);
        // A board can be merged with a same-coloured UI panel, so accept
        // moderately elongated components; the checkerboard check rejects
        // anything that is not an actual 8x8 grid.
        if (ratio < 0.5) continue;
        const rect = searchBoard(
          image,
          {
            x: component.minX * COARSE_STEP,
            y: component.minY * COARSE_STEP,
            width: coarseWidth,
            height: coarseHeight,
          },
          light,
          dark
        );
        if (!rect) continue;
        const score = scoreBoard(image, rect);
        const total = score.score * rect.size;
        if (!best || total > best.score) best = { rect, score: total };
      }
  }
  return best?.rect ?? null;
}

export { pixel as samplePixel, matches as colorMatches };
