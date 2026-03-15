import { useState, useCallback, useEffect } from "react";
import type { StageOutput } from "../types";
import { saveToProject, exportFrameSequence } from "../exportVideo";
import {
  roughenSvg,
  DEFAULT_ROUGHEN,
  STYLE_PRESETS,
  type RoughenOptions,
  type LineStyle,
} from "../lib/roughen";
import { frameName, saveManifest } from "../lib/pipeline";

interface Props {
  input: StageOutput;
  versionCount: number;
  onSave: (output: StageOutput) => void;
}

const STYLES: LineStyle[] = ["felt-pen", "crayon", "pencil"];

export function RoughenStage({ input, versionCount, onSave }: Props) {
  const [opts, setOpts] = useState<RoughenOptions>({ ...DEFAULT_ROUGHEN });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [saved, setSaved] = useState(false);
  const [lastDir, setLastDir] = useState<string | null>(null);

  const frameDir = input.dir!;
  const frameCount = input.frameCount!;

  // Live preview: roughen first frame
  useEffect(() => {
    let cancelled = false;
    const preview = async () => {
      const svg = await loadFrameSvg(frameDir, 0);
      if (cancelled || !svg) return;
      const result = roughenSvg(svg, opts);
      if (cancelled) return;

      const blob = new Blob([result], { type: "image/svg+xml" });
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
    <K extends keyof RoughenOptions>(key: K, value: RoughenOptions[K]) => {
      setOpts((prev) => ({ ...prev, [key]: value }));
      setSaved(false);
    },
    []
  );

  const selectStyle = useCallback((style: LineStyle) => {
    setOpts((prev) => ({
      ...prev,
      style,
      ...STYLE_PRESETS[style],
    }));
    setSaved(false);
  }, []);

  const processAll = useCallback(async () => {
    setProcessing(true);
    setProgress(0);
    setSaved(false);

    const version = String(versionCount + 1).padStart(2, "0");
    const dir = `04-roughened-v${version}`;

    for (let i = 0; i < frameCount; i++) {
      const svg = await loadFrameSvg(frameDir, i);
      if (!svg) continue;

      const result = roughenSvg(svg, { ...opts, seed: opts.seed + i });
      const blob = new Blob([result], { type: "image/svg+xml" });
      await saveToProject(blob, `${dir}/${frameName(i, "svg")}`);
      setProgress(((i + 1) / frameCount) * 0.5);
    }

    // Encode SVG frames to WebM video
    const frameUrls = Array.from({ length: frameCount }, (_, i) =>
      `/output/${dir}/${frameName(i, "svg")}`
    );
    const videoBlob = await exportFrameSequence(
      frameUrls,
      input.fps,
      input.width!,
      input.height!,
      (p) => setProgress(0.5 + p * 0.5) // second half of progress bar
    );
    const videoFilename = `${dir}.webm`;
    const videoUrl = await saveToProject(videoBlob, videoFilename);

    await saveManifest(dir, {
      stage: "roughened",
      fps: input.fps,
      width: input.width,
      height: input.height,
      frameCount,
      params: { ...opts },
      videoUrl,
    });

    setProcessing(false);
    setSaved(true);
    setLastDir(dir);
    onSave({
      type: "svgs",
      dir,
      fps: input.fps,
      width: input.width,
      height: input.height,
      frameCount,
      params: { ...opts },
      url: videoUrl,
    });
  }, [frameDir, frameCount, opts, input, onSave, versionCount]);

  return (
    <div className="pipeline-stage">
      <div className="stage-header">
        <span className="stage-number">4</span>
        <h2>Roughen</h2>
      </div>

      <div className="stage-body">
        {/* Style presets */}
        <div className="style-presets">
          {STYLES.map((s) => (
            <button
              key={s}
              className={`style-button ${opts.style === s ? "active" : ""}`}
              onClick={() => selectStyle(s)}
            >
              {s.replace("-", " ")}
            </button>
          ))}
        </div>

        <div className="stage-controls">
          <label>
            <span>Thickness</span>
            <input
              type="range"
              min={-2}
              max={5}
              step={0.1}
              value={opts.thickness}
              onChange={(e) => updateOpt("thickness", Number(e.target.value))}
            />
            <span className="control-value">{opts.thickness.toFixed(1)}</span>
          </label>
          <label>
            <span>Roughness</span>
            <input
              type="range"
              min={0}
              max={15}
              step={0.5}
              value={opts.roughness}
              onChange={(e) => updateOpt("roughness", Number(e.target.value))}
            />
            <span className="control-value">{opts.roughness}</span>
          </label>
          <label>
            <span>Wobbliness</span>
            <input
              type="range"
              min={1}
              max={20}
              value={Math.round(opts.wobbliness * 100)}
              onChange={(e) =>
                updateOpt("wobbliness", Number(e.target.value) / 100)
              }
            />
            <span className="control-value">
              {(opts.wobbliness * 100).toFixed(0)}%
            </span>
          </label>
          <label>
            <span>Outline Threshold</span>
            <input
              type="range"
              min={0}
              max={255}
              value={opts.luminanceThreshold}
              onChange={(e) =>
                updateOpt("luminanceThreshold", Number(e.target.value))
              }
            />
            <span className="control-value">{opts.luminanceThreshold}</span>
          </label>
          <label>
            <span>Max Chroma</span>
            <input
              type="range"
              min={0}
              max={150}
              value={opts.maxChroma}
              onChange={(e) =>
                updateOpt("maxChroma", Number(e.target.value))
              }
            />
            <span className="control-value">{opts.maxChroma}</span>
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
              ? progress <= 0.5
                ? `Roughening ${Math.round(progress * 200)}%`
                : `Encoding video ${Math.round((progress - 0.5) * 200)}%`
              : `Roughen & Save (${frameCount} frames)`}
          </button>
          {processing && (
            <div className="export-progress">
              <div
                className="export-progress-fill"
                style={{ width: `${progress * 100}%` }}
              />
            </div>
          )}
          {saved && lastDir && (
            <span className="save-status">Saved to /output/{lastDir}/</span>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Helpers ──

async function loadFrameSvg(
  dir: string,
  index: number
): Promise<string | null> {
  const name = frameName(index, "svg");
  const url = `/output/${dir}/${name}`;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}
