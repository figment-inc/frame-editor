import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FrameData, SkipRange, StageOutput } from "./types";
import { useFrameExtractor } from "./hooks/useFrameExtractor";
import {
  exportEditedVideo,
  downloadUrl,
  saveToProject,
} from "./exportVideo";
import { VideoDropZone } from "./components/VideoDropZone";
import { Filmstrip } from "./components/Filmstrip";
import { VideoPlayer } from "./components/VideoPlayer";
import { ChromaKeyStage } from "./components/ChromaKeyStage";
import { VectorizeStage } from "./components/VectorizeStage";
import { RoughenStage } from "./components/RoughenStage";
import { FramePlayer } from "./components/FramePlayer";

type Stage = "empty" | "extracting" | "editing";

const DEFAULT_VIDEO = "/download.mp4";

export function App() {
  const { status, progress, frames, video, extract, extractFromUrl } =
    useFrameExtractor();
  const [editedFrames, setEditedFrames] = useState<FrameData[]>([]);
  // selectedIndex stores the frame's .index (its position in the full array)
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [displayFps, setDisplayFps] = useState<number>(30);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [savedOutputUrl, setSavedOutputUrl] = useState<string | null>(null);
  const [savedFps, setSavedFps] = useState<number | null>(null);
  const [chromaKeyOutput, setChromaKeyOutput] = useState<StageOutput | null>(null);
  const [vectorizeOutput, setVectorizeOutput] = useState<StageOutput | null>(null);
  const [roughenOutputs, setRoughenOutputs] = useState<StageOutput[]>([]);
  const fpsInitialized = useRef(false);
  const autoLoaded = useRef(false);

  // Auto-load the default video on mount
  useEffect(() => {
    if (autoLoaded.current) return;
    autoLoaded.current = true;
    extractFromUrl(DEFAULT_VIDEO);
  }, [extractFromUrl]);

  // Restore pipeline state from saved outputs on mount
  useEffect(() => {
    const restore = async () => {
      let restoredFps: number | null = null;

      // Stage 1: check for edited video + manifest in /output/
      try {
        const res = await fetch("/api/list?dir=");
        const { files } = await res.json();
        const webm = (files as string[]).find(
          (f: string) => f.endsWith(".webm") && !f.startsWith("04-roughened")
        );
        if (webm) {
          setSavedOutputUrl(`/output/${webm}`);
        }
        // Restore fps from stage 1 manifest
        const mRes = await fetch("/output/01-edited-manifest.json");
        if (mRes.ok) {
          const m = await mRes.json();
          restoredFps = m.fps;
        }
      } catch { /* no output yet */ }

      // Stage 2: chromakey
      try {
        const res = await fetch("/output/02-chromakey/manifest.json");
        if (res.ok) {
          const m = await res.json();
          // Use stage 1 fps if available, otherwise fall back to chroma key's
          if (restoredFps === null) restoredFps = m.fps;
          setChromaKeyOutput({
            type: "frames",
            dir: "02-chromakey",
            fps: m.fps,
            width: m.width,
            height: m.height,
            frameCount: m.frameCount,
          });
        }
      } catch { /* not saved yet */ }

      // Stage 3: vectorized
      try {
        const res = await fetch("/output/03-vectorized/manifest.json");
        if (res.ok) {
          const m = await res.json();
          setVectorizeOutput({
            type: "svgs",
            dir: "03-vectorized",
            fps: m.fps,
            width: m.width,
            height: m.height,
            frameCount: m.frameCount,
          });
        }
      } catch { /* not saved yet */ }

      // Stage 4: roughened versions (v01, v02, ...)
      const restoredRoughens: StageOutput[] = [];
      for (let v = 1; v <= 99; v++) {
        const vDir = `04-roughened-v${String(v).padStart(2, "0")}`;
        try {
          const res = await fetch(`/output/${vDir}/manifest.json`);
          if (!res.ok) break;
          const m = await res.json();
          restoredRoughens.push({
            type: "svgs",
            dir: vDir,
            fps: m.fps,
            width: m.width,
            height: m.height,
            frameCount: m.frameCount,
            params: m.params,
            url: m.videoUrl,
          });
        } catch { break; }
      }
      if (restoredRoughens.length > 0) {
        setRoughenOutputs(restoredRoughens);
      }

      if (restoredFps !== null) {
        setSavedFps(restoredFps);
      }
    };

    restore();
  }, []);

  const stage: Stage =
    status === "idle"
      ? "empty"
      : status === "extracting"
        ? "extracting"
        : "editing";

  // Sync frames from extractor into local editable state once done
  if (status === "done" && editedFrames.length === 0 && frames.length > 0) {
    setEditedFrames(frames);
  }

  // Compute native fps from extracted frames
  const nativeFps = useMemo(() => {
    if (editedFrames.length < 2) return 30;
    const first = editedFrames[0].timestamp;
    const last = editedFrames[editedFrames.length - 1].timestamp;
    const dur = last - first;
    if (dur <= 0) return 30;
    return Math.round((editedFrames.length - 1) / dur);
  }, [editedFrames]);

  // Initialize displayFps to native when frames first arrive
  useEffect(() => {
    if (editedFrames.length > 0 && !fpsInitialized.current) {
      setDisplayFps(nativeFps);
      fpsInitialized.current = true;
    }
  }, [editedFrames.length, nativeFps]);

  // Filter frames by display fps
  const displayedFrames = useMemo(() => {
    if (editedFrames.length === 0 || displayFps >= nativeFps) return editedFrames;
    const keepEvery = Math.max(1, Math.round(nativeFps / displayFps));
    return editedFrames.filter((_, i) => i % keepEvery === 0);
  }, [editedFrames, displayFps, nativeFps]);

  // Snap selection to nearest displayed frame when fps changes
  useEffect(() => {
    if (selectedIndex === null || displayedFrames.length === 0) return;
    const exists = displayedFrames.some((f) => f.index === selectedIndex);
    if (!exists) {
      let nearest = displayedFrames[0].index;
      let minDist = Math.abs(nearest - selectedIndex);
      for (const f of displayedFrames) {
        const dist = Math.abs(f.index - selectedIndex);
        if (dist < minDist) {
          minDist = dist;
          nearest = f.index;
        }
      }
      setSelectedIndex(nearest);
    }
  }, [displayedFrames, selectedIndex]);

  const handleVideoSelected = useCallback(
    (file: File) => {
      setEditedFrames([]);
      setSelectedIndex(null);
      fpsInitialized.current = false;
      extract(file);
    },
    [extract]
  );

  const handleSelectFrame = useCallback((index: number) => {
    setSelectedIndex(index);
  }, []);

  const toggleDeletion = useCallback((index: number) => {
    setEditedFrames((prev) =>
      prev.map((f) =>
        f.index === index ? { ...f, deleted: !f.deleted } : f
      )
    );
  }, []);

  // Keyboard handler: navigate through displayedFrames
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      if (
        (e.key === "Delete" || e.key === "Backspace" || e.key === "d") &&
        selectedIndex !== null
      ) {
        e.preventDefault();
        toggleDeletion(selectedIndex);
        return;
      }

      if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) => {
          const curPos =
            prev === null
              ? -1
              : displayedFrames.findIndex((f) => f.index === prev);
          const nextPos = (curPos + 1) % displayedFrames.length;
          return displayedFrames[nextPos]?.index ?? prev;
        });
        return;
      }

      if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((prev) => {
          const curPos =
            prev === null
              ? 0
              : displayedFrames.findIndex((f) => f.index === prev);
          const nextPos =
            (curPos - 1 + displayedFrames.length) % displayedFrames.length;
          return displayedFrames[nextPos]?.index ?? prev;
        });
        return;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedIndex, displayedFrames, toggleDeletion]);

  // Skip ranges computed from displayed frames only
  const skipRanges = useMemo(() => {
    return computeSkipRanges(displayedFrames);
  }, [displayedFrames]);

  // Active (non-deleted) displayed frames for export
  const activeFrames = useMemo(
    () => displayedFrames.filter((f) => !f.deleted),
    [displayedFrames]
  );

  const handleSaveOriginal = useCallback(() => {
    if (!video) return;
    downloadUrl(video.objectUrl, video.name);
  }, [video]);

  const handleSaveEdit = useCallback(async () => {
    if (!video || activeFrames.length === 0 || exporting) return;
    setExporting(true);
    setExportProgress(0);
    try {
      const blob = await exportEditedVideo(
        video.objectUrl,
        activeFrames,
        displayFps,
        video.width,
        video.height,
        setExportProgress
      );
      const baseName = video.name.replace(/\.[^.]+$/, "");
      const filename = `${baseName}-edited.webm`;
      const url = await saveToProject(blob, filename);
      // Save stage 1 manifest so fps is preserved across refreshes
      const manifestBlob = new Blob(
        [JSON.stringify({ fps: displayFps, width: video.width, height: video.height }, null, 2)],
        { type: "application/json" }
      );
      await saveToProject(manifestBlob, "01-edited-manifest.json");
      setSavedOutputUrl(url);
      setSavedFps(displayFps);
    } finally {
      setExporting(false);
      setExportProgress(0);
    }
  }, [video, activeFrames, displayFps, exporting]);

  // Seek video to selected frame's timestamp
  const seekTimestamp =
    selectedIndex !== null && editedFrames[selectedIndex]
      ? editedFrames[selectedIndex].timestamp
      : null;

  return (
    <div className="app">
      <header className="app-header">
        <h1>Frame Editor</h1>
        {stage === "editing" && video && (
          <span className="video-name">{video.name}</span>
        )}
      </header>

      {stage === "empty" && (
        <VideoDropZone onVideoSelected={handleVideoSelected} />
      )}

      {stage === "extracting" && (
        <div className="extracting">
          <div className="progress-bar">
            <div
              className="progress-fill"
              style={{ width: `${progress * 100}%` }}
            />
          </div>
          <p>Extracting frames... {Math.round(progress * 100)}%</p>
        </div>
      )}

      {stage === "editing" && video && (
        <>
          <VideoPlayer
            video={video}
            displayedFrames={displayedFrames}
            skipRanges={skipRanges}
            nativeFps={nativeFps}
            displayFps={displayFps}
            seekTo={seekTimestamp}
          />
          <div className="save-bar">
            <button
              className="save-button"
              onClick={handleSaveOriginal}
            >
              Save Original
            </button>
            <button
              className="save-button save-button-primary"
              onClick={handleSaveEdit}
              disabled={exporting || activeFrames.length === 0}
            >
              {exporting
                ? `Exporting ${Math.round(exportProgress * 100)}%`
                : `Save Edit (${activeFrames.length} frames)`}
            </button>
            {exporting && (
              <div className="export-progress">
                <div
                  className="export-progress-fill"
                  style={{ width: `${exportProgress * 100}%` }}
                />
              </div>
            )}
            {savedOutputUrl && !exporting && (
              <span className="save-status">
                Saved to {savedOutputUrl}
              </span>
            )}
          </div>
          <Filmstrip
            frames={displayedFrames}
            selectedIndex={selectedIndex}
            onSelectFrame={handleSelectFrame}
            nativeFps={nativeFps}
            displayFps={displayFps}
            onDisplayFpsChange={setDisplayFps}
          />

          {savedOutputUrl && (
            <div className="pipeline-output">
              <div className="pipeline-output-header">
                <span className="pipeline-label">Stage 1 Output</span>
                <span className="pipeline-file">{savedOutputUrl}</span>
              </div>
              <video
                src={savedOutputUrl}
                controls
                loop
                className="pipeline-preview"
              />
            </div>
          )}
        </>
      )}

      {/* Pipeline stages — each appears when the previous stage has output */}

      {savedOutputUrl && video && savedFps && (
        <ChromaKeyStage
          input={{
            type: "video",
            url: savedOutputUrl,
            fps: savedFps,
            width: video.width,
            height: video.height,
          }}
          onSave={setChromaKeyOutput}
        />
      )}

      {chromaKeyOutput && (
        <VectorizeStage input={chromaKeyOutput} onSave={setVectorizeOutput} />
      )}

      {vectorizeOutput && (
        <RoughenStage
          input={vectorizeOutput}
          versionCount={roughenOutputs.length}
          onSave={(o) => setRoughenOutputs((prev) => [...prev, o])}
        />
      )}

      {roughenOutputs.map((output, i) => (
        <div key={output.dir} className="pipeline-output">
          <div className="pipeline-output-header">
            <span className="pipeline-label">Roughen v{String(i + 1).padStart(2, "0")}</span>
            <span className="pipeline-file">/output/{output.dir}/</span>
          </div>
          {output.params && (
            <div className="version-params">
              {formatParams(output.params)}
            </div>
          )}
          {output.url ? (
            <video
              src={output.url}
              controls
              loop
              className="pipeline-preview"
            />
          ) : (
            <FramePlayer output={output} />
          )}
        </div>
      ))}
    </div>
  );
}

function computeSkipRanges(frames: FrameData[]): SkipRange[] {
  if (frames.length === 0) return [];

  const sorted = [...frames].sort((a, b) => a.timestamp - b.timestamp);
  const interval =
    sorted.length > 1 ? sorted[1].timestamp - sorted[0].timestamp : 1;

  const ranges: SkipRange[] = [];
  let rangeStart: number | null = null;

  for (const frame of sorted) {
    if (frame.deleted) {
      if (rangeStart === null) {
        rangeStart = frame.timestamp;
      }
    } else {
      if (rangeStart !== null) {
        ranges.push({ start: rangeStart, end: frame.timestamp });
        rangeStart = null;
      }
    }
  }

  // Handle trailing deleted frames
  if (rangeStart !== null) {
    const lastFrame = sorted[sorted.length - 1];
    ranges.push({ start: rangeStart, end: lastFrame.timestamp + interval });
  }

  return ranges;
}

function formatParams(params: Record<string, unknown>): string {
  const labels: Record<string, (v: unknown) => string> = {
    style: (v) => String(v),
    thickness: (v) => `thick ${v}`,
    roughness: (v) => `rough ${v}`,
    wobbliness: (v) => `wobble ${(Number(v) * 100).toFixed(0)}%`,
    luminanceThreshold: (v) => `threshold ${v}`,
  };
  return Object.entries(params)
    .filter(([k]) => k in labels)
    .map(([k, v]) => labels[k](v))
    .join("  ·  ");
}
