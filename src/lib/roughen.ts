/**
 * SVG filter-based roughening for hand-drawn line styles.
 * Applies feTurbulence + feDisplacementMap + feMorphology
 * only to paths below a luminance threshold (the "outlines").
 */

export type LineStyle = "felt-pen" | "crayon" | "pencil";

export interface RoughenOptions {
  style: LineStyle;
  thickness: number;     // -2 to 5 — negative = thinner, positive = thicker
  roughness: number;     // 0–15 — feDisplacementMap scale
  wobbliness: number;    // 0.01–0.2 — feTurbulence baseFrequency (lower = bigger waves)
  luminanceThreshold: number; // 0–255 — paths darker than this get the filter
  maxChroma: number;     // 0–255 — max channel spread (max-min) to count as outline
  seed: number;          // noise seed for deterministic output
}

export const STYLE_PRESETS: Record<LineStyle, Partial<RoughenOptions>> = {
  "felt-pen": {
    thickness: 1.5,
    roughness: 4,
    wobbliness: 0.04,
  },
  crayon: {
    thickness: 1,
    roughness: 3,
    wobbliness: 0.08,
  },
  pencil: {
    thickness: -0.3,
    roughness: 2,
    wobbliness: 0.03,
  },
};

export const DEFAULT_ROUGHEN: RoughenOptions = {
  style: "felt-pen",
  ...STYLE_PRESETS["felt-pen"],
  thickness: 1.5,
  roughness: 4,
  wobbliness: 0.04,
  luminanceThreshold: 80,
  maxChroma: 40,
  seed: 42,
};

/**
 * Applies hand-drawn SVG filter to dark paths in the SVG string.
 */
export function roughenSvg(svg: string, opts: RoughenOptions): string {
  const filterId = "roughen";
  const filterDef = buildFilterDef(filterId, opts);

  // Insert <defs> with filter right after the opening <svg> tag
  const svgOpenEnd = svg.indexOf(">") + 1;
  const before = svg.slice(0, svgOpenEnd);
  const after = svg.slice(svgOpenEnd);

  // Process paths: add filter to dark, achromatic ones (true outlines)
  const processed = after.replace(
    /<path([^>]*?)\/>/g,
    (match, attrs: string) => {
      const info = extractColorInfo(attrs);
      if (
        info !== null &&
        info.luminance < opts.luminanceThreshold &&
        info.chroma <= opts.maxChroma
      ) {
        return `<path${attrs} filter="url(#${filterId})"/>`;
      }
      return match;
    }
  );

  return `${before}\n<defs>\n${filterDef}\n</defs>\n${processed}`;
}

// ── Filter construction ──

function buildFilterDef(id: string, opts: RoughenOptions): string {
  const { style, thickness, roughness, wobbliness, seed } = opts;

  // Expand filter region to accommodate displacement + thickness
  const pad = Math.max(20, roughness * 3 + Math.abs(thickness) * 2);
  let f = `<filter id="${id}" x="-${pad}%" y="-${pad}%" width="${100 + pad * 2}%" height="${100 + pad * 2}%">\n`;

  const noiseType = style === "crayon" ? "fractalNoise" : "turbulence";
  const octaves = style === "crayon" ? 5 : style === "pencil" ? 3 : 4;

  // 1. Generate noise pattern
  f += `  <feTurbulence type="${noiseType}" baseFrequency="${wobbliness}" numOctaves="${octaves}" seed="${seed}" result="noise"/>\n`;

  // 2. Edge extraction: erode to get stable interior, subtract to get border.
  //    This ensures only contours get displaced — large fills stay stable.
  f += `  <feMorphology in="SourceGraphic" operator="erode" radius="1" result="core"/>\n`;
  f += `  <feComposite in="SourceGraphic" in2="core" operator="out" result="border"/>\n`;

  // 3. Displace only the border pixels (edge wobble)
  let lastEdge = "border";
  if (roughness > 0) {
    f += `  <feDisplacementMap in="border" in2="noise" scale="${roughness}" xChannelSelector="R" yChannelSelector="G" result="roughBorder"/>\n`;
    lastEdge = "roughBorder";
  }

  // 4. Thickness via morphology + Gaussian smooth to prevent blockiness
  if (thickness > 0.1) {
    f += `  <feMorphology in="${lastEdge}" operator="dilate" radius="${thickness}" result="thickBorder"/>\n`;
    // Blur then re-threshold alpha for smooth rounded edges instead of blocky
    const blur = Math.max(0.3, thickness * 0.35);
    f += `  <feGaussianBlur in="thickBorder" stdDeviation="${blur.toFixed(2)}" result="softBorder"/>\n`;
    f += `  <feComponentTransfer in="softBorder" result="crispBorder">\n`;
    f += `    <feFuncA type="linear" slope="10" intercept="-3.5"/>\n`;
    f += `  </feComponentTransfer>\n`;
    lastEdge = "crispBorder";
  } else if (thickness < -0.1) {
    f += `  <feMorphology in="${lastEdge}" operator="erode" radius="${Math.abs(thickness)}" result="thinBorder"/>\n`;
    lastEdge = "thinBorder";
  }

  // 5. Crayon: grain texture overlay
  if (style === "crayon") {
    f += `  <feTurbulence type="fractalNoise" baseFrequency="1.2" numOctaves="3" seed="${seed + 100}" result="grain"/>\n`;
    f += `  <feColorMatrix in="grain" type="luminanceToAlpha" result="grainAlpha"/>\n`;
    f += `  <feComponentTransfer in="grainAlpha" result="grainMask">\n`;
    f += `    <feFuncA type="linear" slope="1.5" intercept="-0.25"/>\n`;
    f += `  </feComponentTransfer>\n`;
    f += `  <feComposite in="${lastEdge}" in2="grainMask" operator="in" result="textured"/>\n`;
    lastEdge = "textured";
  }

  // 6. Pencil: slight blur for soft edge
  if (style === "pencil") {
    f += `  <feGaussianBlur in="${lastEdge}" stdDeviation="0.4" result="softened"/>\n`;
    lastEdge = "softened";
  }

  // 7. Merge: stable interior + roughened edges on top
  f += `  <feMerge>\n`;
  f += `    <feMergeNode in="core"/>\n`;
  f += `    <feMergeNode in="${lastEdge}"/>\n`;
  f += `  </feMerge>\n`;

  f += `</filter>`;
  return f;
}

// ── Helpers ──

function extractColorInfo(
  pathAttrs: string
): { luminance: number; chroma: number } | null {
  const match = pathAttrs.match(/fill="rgb\((\d+),(\d+),(\d+)\)"/);
  if (!match) return null;
  const r = Number(match[1]);
  const g = Number(match[2]);
  const b = Number(match[3]);
  // ITU-R BT.601 luminance
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  // Chroma: max channel spread — low for grays/blacks, high for saturated colors
  const chroma = Math.max(r, g, b) - Math.min(r, g, b);
  return { luminance, chroma };
}
