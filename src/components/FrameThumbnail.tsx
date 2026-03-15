import { useCallback } from "react";
import type { FrameData } from "../types";

interface Props {
  frame: FrameData;
  selected: boolean;
  onSelect: (index: number) => void;
}

export function FrameThumbnail({ frame, selected, onSelect }: Props) {
  const handleClick = useCallback(() => {
    onSelect(frame.index);
  }, [frame.index, onSelect]);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  const classes = [
    "frame-thumbnail",
    frame.deleted ? "deleted" : "",
    selected ? "selected" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      className={classes}
      onClick={handleClick}
      title={`${formatTime(frame.timestamp)}${frame.deleted ? " (deleted)" : ""}`}
    >
      <img src={frame.thumbnailUrl} alt={`Frame at ${formatTime(frame.timestamp)}`} />
      <span className="frame-time">{formatTime(frame.timestamp)}</span>
      {frame.deleted && <div className="frame-deleted-overlay">&#10005;</div>}
    </button>
  );
}
