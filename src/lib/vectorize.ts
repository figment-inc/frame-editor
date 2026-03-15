/**
 * Color-quantize + run-length vectorizer.
 * Quantizes the image to N colors, then builds filled SVG regions
 * by run-length encoding pixel rows and merging vertically.
 *
 * Handles transparency: transparent pixels are omitted entirely.
 */

export interface VectorizeOptions {
  numColors: number;    // color palette size (2–32)
  scale: number;        // downscale factor (1 = full res, 2 = half, etc.)
  minArea: number;      // discard regions smaller than this many pixels
}

export const DEFAULT_VECTORIZE: VectorizeOptions = {
  numColors: 24,
  scale: 1,
  minArea: 1,
};

export function vectorize(
  imageData: ImageData,
  opts: VectorizeOptions
): string {
  const { numColors, scale, minArea } = opts;

  // 1. Optionally downscale
  const srcW = imageData.width;
  const srcH = imageData.height;
  let working = imageData;

  if (scale > 1) {
    working = downscale(imageData, scale);
  }

  const { width: w, height: h } = working;

  // 2. Quantize colors (transparent = index -1)
  const { palette, indexed } = quantize(working, numColors);

  // 3. For each color, collect horizontal runs and merge into rects
  const allRects: { color: string; rects: Rect[] }[] = [];

  for (let ci = 0; ci < palette.length; ci++) {
    const runs = collectRuns(indexed, w, h, ci);
    const merged = mergeRuns(runs);
    const filtered = merged.filter((r) => r.w * r.h >= minArea);
    if (filtered.length === 0) continue;

    const [r, g, b] = palette[ci];
    allRects.push({ color: `rgb(${r},${g},${b})`, rects: filtered });
  }

  // 4. Sort colors by total area (largest first = background layers)
  allRects.sort(
    (a, b) =>
      b.rects.reduce((s, r) => s + r.w * r.h, 0) -
      a.rects.reduce((s, r) => s + r.w * r.h, 0)
  );

  // 5. Build SVG — use full-res viewBox so it displays at original size
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${srcW} ${srcH}" width="${srcW}" height="${srcH}">\n`;

  for (const { color, rects } of allRects) {
    // Batch all rects of the same color into one path for efficiency
    let d = "";
    for (const r of rects) {
      // Scale rect coordinates back to original resolution
      const x = r.x * scale;
      const y = r.y * scale;
      const rw = r.w * scale;
      const rh = r.h * scale;
      d += `M${x} ${y} L${x + rw} ${y} L${x + rw} ${y + rh} L${x} ${y + rh} Z `;
    }
    svg += `<path d="${d.trim()}" fill="${color}" stroke="none"/>\n`;
  }

  svg += `</svg>`;
  return svg;
}

// ── Types ──

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Run {
  x: number;
  y: number;
  w: number;
}

// ── Downscale ──

function downscale(src: ImageData, factor: number): ImageData {
  const dw = Math.floor(src.width / factor);
  const dh = Math.floor(src.height / factor);
  const canvas = document.createElement("canvas");
  canvas.width = dw;
  canvas.height = dh;
  const ctx = canvas.getContext("2d")!;

  const srcCanvas = document.createElement("canvas");
  srcCanvas.width = src.width;
  srcCanvas.height = src.height;
  srcCanvas.getContext("2d")!.putImageData(src, 0, 0);

  ctx.drawImage(srcCanvas, 0, 0, dw, dh);
  return ctx.getImageData(0, 0, dw, dh);
}

// ── Color quantization (k-means++, transparency-aware) ──

interface QuantizeResult {
  palette: number[][];      // [[r,g,b], ...]
  indexed: Int16Array;      // per-pixel color index, -1 = transparent
}

function quantize(imageData: ImageData, k: number): QuantizeResult {
  const { data, width, height } = imageData;
  const pixelCount = width * height;

  const samples: number[][] = [];
  const step = Math.max(1, Math.floor(pixelCount / 5000));
  for (let i = 0; i < pixelCount; i += step) {
    const off = i * 4;
    if (data[off + 3] < 128) continue;
    samples.push([data[off], data[off + 1], data[off + 2]]);
  }

  if (samples.length === 0) {
    return { palette: [], indexed: new Int16Array(pixelCount).fill(-1) };
  }

  // k-means++ initialization
  const centroids: number[][] = [];
  const actualK = Math.min(k, samples.length);

  centroids.push([...samples[Math.floor(Math.random() * samples.length)]]);

  const distances = new Float64Array(samples.length).fill(Infinity);
  for (let ci = 1; ci < actualK; ci++) {
    const lastC = centroids[ci - 1];
    for (let si = 0; si < samples.length; si++) {
      const s = samples[si];
      const dr = s[0] - lastC[0];
      const dg = s[1] - lastC[1];
      const db = s[2] - lastC[2];
      const dist = dr * dr + dg * dg + db * db;
      if (dist < distances[si]) distances[si] = dist;
    }

    let totalDist = 0;
    for (let si = 0; si < samples.length; si++) totalDist += distances[si];
    let threshold = Math.random() * totalDist;
    let chosen = 0;
    for (let si = 0; si < samples.length; si++) {
      threshold -= distances[si];
      if (threshold <= 0) { chosen = si; break; }
    }
    centroids.push([...samples[chosen]]);
  }

  const indexed = new Int16Array(pixelCount);

  for (let iter = 0; iter < 12; iter++) {
    let changed = false;

    for (let i = 0; i < pixelCount; i++) {
      const off = i * 4;
      if (data[off + 3] < 128) {
        indexed[i] = -1;
        continue;
      }

      let bestDist = Infinity;
      let bestK = 0;
      for (let j = 0; j < centroids.length; j++) {
        const dr = data[off] - centroids[j][0];
        const dg = data[off + 1] - centroids[j][1];
        const db = data[off + 2] - centroids[j][2];
        const dist = dr * dr + dg * dg + db * db;
        if (dist < bestDist) {
          bestDist = dist;
          bestK = j;
        }
      }
      if (indexed[i] !== bestK) {
        indexed[i] = bestK;
        changed = true;
      }
    }

    if (!changed) break;

    const sums = centroids.map(() => [0, 0, 0]);
    const counts = new Uint32Array(centroids.length);
    for (let i = 0; i < pixelCount; i++) {
      if (indexed[i] < 0) continue;
      const off = i * 4;
      const c = indexed[i];
      sums[c][0] += data[off];
      sums[c][1] += data[off + 1];
      sums[c][2] += data[off + 2];
      counts[c]++;
    }
    for (let j = 0; j < centroids.length; j++) {
      if (counts[j] > 0) {
        centroids[j] = [
          Math.round(sums[j][0] / counts[j]),
          Math.round(sums[j][1] / counts[j]),
          Math.round(sums[j][2] / counts[j]),
        ];
      }
    }
  }

  return { palette: centroids, indexed };
}

// ── Run-length encoding ──

function collectRuns(
  indexed: Int16Array,
  w: number,
  h: number,
  colorIndex: number
): Run[] {
  const runs: Run[] = [];

  for (let y = 0; y < h; y++) {
    let runStart = -1;
    for (let x = 0; x <= w; x++) {
      const idx = y * w + x;
      const match = x < w && indexed[idx] === colorIndex;

      if (match && runStart < 0) {
        runStart = x;
      } else if (!match && runStart >= 0) {
        runs.push({ x: runStart, y, w: x - runStart });
        runStart = -1;
      }
    }
  }

  return runs;
}

// ── Merge adjacent identical runs into rects ──

function mergeRuns(runs: Run[]): Rect[] {
  if (runs.length === 0) return [];

  const rects: Rect[] = [];

  runs.sort((a, b) => a.x - b.x || a.y - b.y || a.w - b.w);

  const groups = new Map<string, Run[]>();
  for (const run of runs) {
    const key = `${run.x}:${run.w}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(run);
  }

  for (const group of groups.values()) {
    group.sort((a, b) => a.y - b.y);

    let currentRect: Rect = {
      x: group[0].x,
      y: group[0].y,
      w: group[0].w,
      h: 1,
    };

    for (let i = 1; i < group.length; i++) {
      const run = group[i];
      if (run.y === currentRect.y + currentRect.h) {
        currentRect.h++;
      } else {
        rects.push(currentRect);
        currentRect = { x: run.x, y: run.y, w: run.w, h: 1 };
      }
    }
    rects.push(currentRect);
  }

  return rects;
}
