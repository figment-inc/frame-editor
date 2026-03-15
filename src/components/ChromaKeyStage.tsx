import { useState, useCallback, useEffect } from "react";
import type { StageOutput } from "../types";
import { saveToProject } from "../exportVideo";
import {
  applyChromaKey,
  DEFAULT_CHROMA,
  type ChromaKeyOptions,
} from "../lib/chromaKey";
import { extractVideoFrames, frameName, saveManifest } from "../lib/pipeline";

interface Props {
  input: StageOutput;
  onSave: (output: StageOutput) => void;
}

const DIR = "02-chromakey";

export function ChromaKeyStage({ input, onSave }: Props) {
  const [opts, setOpts] = useState<ChromaKeyOptions>({ ...DEFAULT_CHROMA });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [saved, setSaved] = useState(false);

  const videoUrl = input.url!;

  // Live preview: process first frame with current settings
  useEffect(() => {
    let cancelled = false;
    const preview = async () => {
      const video = document.createElement("video");
      video.src = videoUrl;
      video.muted = true;
      video.preload = "auto";
      video.crossOrigin = "anonymous";
      await new Promise<void>((r) =>
        video.addEventListener("loadeddata", () => r(), { once: true })
      );

      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(video, 0, 0);

      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      applyChromaKey(imageData, opts);
      ctx.putImageData(imageData, 0, 0);

      if (!cancelled) {
        setPreviewUrl(canvas.toDataURL("image/png"));
      }
    };
    preview();
    return () => {
      cancelled = true;
    };
  }, [videoUrl, opts]);

  const updateOpt = useCallback(
    <K extends keyof ChromaKeyOptions>(key: K, value: ChromaKeyOptions[K]) => {
      setOpts((prev) => ({ ...prev, [key]: value }));
      setSaved(false);
    },
    []
  );

  const processAll = useCallback(async () => {
    setProcessing(true);
    setProgress(0);
    setSaved(false);

    const result = await extractVideoFrames(
      videoUrl,
      input.fps,
      async (canvas, ctx, index, total) => {
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        applyChromaKey(imageData, opts);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.putImageData(imageData, 0, 0);

        const blob = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject()),
            "image/png"
          )
        );
        await saveToProject(blob, `${DIR}/${frameName(index, "png")}`);
        setProgress((index + 1) / total);
      }
    );

    await saveManifest(DIR, {
      stage: "chromakey",
      fps: input.fps,
      width: result.width,
      height: result.height,
      frameCount: result.frameCount,
    });

    setProcessing(false);
    setSaved(true);
    onSave({
      type: "frames",
      dir: DIR,
      fps: input.fps,
      width: result.width,
      height: result.height,
      frameCount: result.frameCount,
    });
  }, [videoUrl, input.fps, opts, onSave]);

  return (
    <div className="pipeline-stage">
      <div className="stage-header">
        <span className="stage-number">2</span>
        <h2>Chroma Key</h2>
      </div>

      <div className="stage-body">
        <div className="stage-controls">
          <label>
            <span>Hue Center</span>
            <input
              type="range"
              min={0}
              max={360}
              value={opts.hueCenter}
              onChange={(e) => updateOpt("hueCenter", Number(e.target.value))}
            />
            <span className="control-value">{opts.hueCenter}°</span>
          </label>
          <label>
            <span>Hue Range</span>
            <input
              type="range"
              min={5}
              max={90}
              value={opts.hueRange}
              onChange={(e) => updateOpt("hueRange", Number(e.target.value))}
            />
            <span className="control-value">±{opts.hueRange}°</span>
          </label>
          <label>
            <span>Min Saturation</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(opts.satMin * 100)}
              onChange={(e) =>
                updateOpt("satMin", Number(e.target.value) / 100)
              }
            />
            <span className="control-value">
              {Math.round(opts.satMin * 100)}%
            </span>
          </label>
          <label>
            <span>Feather</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(opts.feather * 100)}
              onChange={(e) =>
                updateOpt("feather", Number(e.target.value) / 100)
              }
            />
            <span className="control-value">
              {Math.round(opts.feather * 100)}%
            </span>
          </label>
        </div>

        {previewUrl && (
          <div className="stage-preview-container">
            <div className="checkerboard-bg">
              <img src={previewUrl} className="stage-preview" />
            </div>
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
              ? `Processing ${Math.round(progress * 100)}%`
              : "Process All Frames"}
          </button>
          {processing && (
            <div className="export-progress">
              <div
                className="export-progress-fill"
                style={{ width: `${progress * 100}%` }}
              />
            </div>
          )}
          {saved && <span className="save-status">Saved to /output/{DIR}/</span>}
        </div>
      </div>
    </div>
  );
}
