import { useCallback } from "react";
import type { FrameData } from "../types";
import { FrameThumbnail } from "./FrameThumbnail";

interface Props {
  frames: FrameData[];
  selectedIndex: number | null;
  onSelectFrame: (index: number) => void;
  nativeFps: number;
  displayFps: number;
  onDisplayFpsChange: (fps: number) => void;
}

export function Filmstrip({
  frames,
  selectedIndex,
  onSelectFrame,
  nativeFps,
  displayFps,
  onDisplayFpsChange,
}: Props) {
  const deletedCount = frames.filter((f) => f.deleted).length;

  const handleFpsChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      onDisplayFpsChange(Number(e.target.value));
    },
    [onDisplayFpsChange]
  );

  return (
    <div className="filmstrip-container">
      <div className="filmstrip-header">
        <span>{frames.length} frames</span>
        <div className="fps-control">
          <label className="fps-label">
            <span className="fps-value">{displayFps} fps</span>
            <input
              type="range"
              className="fps-slider"
              min={1}
              max={nativeFps}
              value={displayFps}
              onChange={handleFpsChange}
            />
            <span className="fps-range-label">{nativeFps}</span>
          </label>
        </div>
        <span className="filmstrip-hint">
          <kbd>d</kbd> delete &middot; <kbd>&larr;</kbd><kbd>&rarr;</kbd> navigate
        </span>
        {deletedCount > 0 && (
          <span className="filmstrip-deleted-count">
            {deletedCount} deleted
          </span>
        )}
      </div>
      <div className="filmstrip">
        {frames.map((frame) => (
          <FrameThumbnail
            key={frame.index}
            frame={frame}
            selected={selectedIndex === frame.index}
            onSelect={onSelectFrame}
          />
        ))}
      </div>
    </div>
  );
}
