import { useState, useCallback, useEffect } from "react";
import type { StageOutput } from "../types";
import { saveToProject } from "../exportVideo";
import {
  vectorize,
  DEFAULT_VECTORIZE,
  type VectorizeOptions,
} from "../lib/vectorize";
import { frameName, saveManifest } from "../lib/pipeline";

interface Props {
  input: StageOutput;
  onSave: (output: StageOutput) => void;
}

const DIR = "03-vectorized";

export function VectorizeStage({ input, onSave }: Props) {
  const [opts, setOpts] = useState<VectorizeOptions>({ ...DEFAULT_VECTORIZE });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [saved, setSaved] = useState(false);

  const frameDir = input.dir!;
  const frameCount = input.frameCount!;

  // Live preview: vectorize first frame, render as image to avoid DOM overload
  useEffect(() => {
    let cancelled = false;
    const preview = async () => {
      const imageData = await loadFrameAsImageData(frameDir, 0);
      if (cancelled || !imageData) return;

      // For preview, enforce a minimum scale to keep it fast
      const previewOpts = {
        ...opts,
        scale: Math.max(opts.scale, 2),
      };
      const svg = vectorize(imageData, previewOpts);
      if (cancelled) return;

      // Render SVG as blob URL → img (avoids injecting thousands of DOM nodes)
      const blob = new Blob([svg], { type: "image/svg+xml" });
      const url = URL.createObjectURL(blob);
      if (!cancelled) {
        setPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
      } else {
        URL.revokeObjectURL(url);
      }
    };
    preview();
    return () => {
      cancelled = true;
    };
  }, [frameDir, opts]);

  const updateOpt = useCallback(
    <K extends keyof VectorizeOptions>(key: K, value: VectorizeOptions[K]) => {
      setOpts((prev) => ({ ...prev, [key]: value }));
      setSaved(false);
    },
    []
  );

  const processAll = useCallback(async () => {
    setProcessing(true);
    setProgress(0);
    setSaved(false);

    for (let i = 0; i < frameCount; i++) {
      const imageData = await loadFrameAsImageData(frameDir, i);
      if (!imageData) continue;

      const svg = vectorize(imageData, opts);
      const blob = new Blob([svg], { type: "image/svg+xml" });
      await saveToProject(blob, `${DIR}/${frameName(i, "svg")}`);
      setProgress((i + 1) / frameCount);
    }

    await saveManifest(DIR, {
      stage: "vectorized",
      fps: input.fps,
      width: input.width,
      height: input.height,
      frameCount,
    });

    setProcessing(false);
    setSaved(true);
    onSave({
      type: "svgs",
      dir: DIR,
      fps: input.fps,
      width: input.width,
      height: input.height,
      frameCount,
    });
  }, [frameDir, frameCount, opts, input, onSave]);

  return (
    <div className="pipeline-stage">
      <div className="stage-header">
        <span className="stage-number">3</span>
        <h2>Vectorize</h2>
      </div>

      <div className="stage-body">
        <div className="stage-controls">
          <label>
            <span>Colors</span>
            <input
              type="range"
              min={2}
              max={24}
              value={opts.numColors}
              onChange={(e) => updateOpt("numColors", Number(e.target.value))}
            />
            <span className="control-value">{opts.numColors}</span>
          </label>
          <label>
            <span>Detail (1/scale)</span>
            <input
              type="range"
              min={1}
              max={8}
              value={opts.scale}
              onChange={(e) => updateOpt("scale", Number(e.target.value))}
            />
            <span className="control-value">1/{opts.scale}</span>
          </label>
          <label>
            <span>Min Area</span>
            <input
              type="range"
              min={1}
              max={50}
              value={opts.minArea}
              onChange={(e) => updateOpt("minArea", Number(e.target.value))}
            />
            <span className="control-value">{opts.minArea}px</span>
          </label>
        </div>

        {previewUrl && (
          <div className="stage-preview-container">
            <img src={previewUrl} className="stage-preview" />
            <span className="preview-label">Preview (first frame)</span>
          </div>
        )}

        <div className="stage-actions">
          <button
            className="save-button save-button-primary"
            onClick={processAll}
            disabled={processing}
          >
            {processing
              ? `Vectorizing ${Math.round(progress * 100)}%`
              : `Vectorize All (${frameCount} frames)`}
          </button>
          {processing && (
            <div className="export-progress">
              <div
                className="export-progress-fill"
                style={{ width: `${progress * 100}%` }}
              />
            </div>
          )}
          {saved && (
            <span className="save-status">Saved to /output/{DIR}/</span>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Helpers ──

async function loadFrameAsImageData(
  dir: string,
  index: number
): Promise<ImageData | null> {
  const name = frameName(index, "png");
  const url = `/output/${dir}/${name}`;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      resolve(ctx.getImageData(0, 0, canvas.width, canvas.height));
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}
