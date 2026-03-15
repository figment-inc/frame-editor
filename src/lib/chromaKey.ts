/**
 * Green-screen removal via HSL-space chroma keying.
 * Operates directly on ImageData pixels.
 */

export interface ChromaKeyOptions {
  hueCenter: number;   // target hue in degrees (120 = green)
  hueRange: number;    // ± degrees around center to key out
  satMin: number;      // minimum saturation (0–1) to consider as chroma
  lumMin: number;      // minimum luminance (0–1) — don't key very dark pixels
  lumMax: number;      // maximum luminance (0–1) — don't key very bright pixels
  feather: number;     // edge softness (0–1), fraction of range to feather
}

export const DEFAULT_CHROMA: ChromaKeyOptions = {
  hueCenter: 120,
  hueRange: 40,
  satMin: 0.25,
  lumMin: 0.15,
  lumMax: 0.85,
  feather: 0.3,
};

export function applyChromaKey(imageData: ImageData, opts: ChromaKeyOptions) {
  const { hueCenter, hueRange, satMin, lumMin, lumMax, feather } = opts;
  const d = imageData.data;
  const featherZone = hueRange * feather;

  // Wider despill range: any pixel whose hue is near the key color gets despilled
  const despillRange = hueRange * 1.5;

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const [h, s, l] = rgbToHsl(r, g, b);
    const hueDist = hueDistance(h, hueCenter);

    // Despill pass: clamp green channel for ANY pixel near the key hue,
    // regardless of luminance/saturation. Catches dark/desaturated artifacts.
    if (hueDist < despillRange && g > r && g > b) {
      const cap = Math.round(Math.max(r, b));
      d[i + 1] = cap;
    }

    // Skip very dark or very bright pixels for alpha keying
    if (l < lumMin || l > lumMax) continue;
    // Skip desaturated pixels for alpha keying
    if (s < satMin) continue;

    if (hueDist < hueRange) {
      if (hueDist < hueRange - featherZone) {
        // Fully inside key zone
        d[i + 3] = 0;
      } else {
        // Feather zone — fade alpha
        const t = (hueDist - (hueRange - featherZone)) / featherZone;
        d[i + 3] = Math.round(t * d[i + 3]);
      }
    }
  }
}

function hueDistance(a: number, b: number): number {
  const d = Math.abs(a - b);
  return d > 180 ? 360 - d : d;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;

  if (max === min) return [0, 0, l];

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;

  return [h * 360, s, l];
}
