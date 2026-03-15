import { useState, useEffect, useRef, useCallback } from "react";
import type { StageOutput } from "../types";
import { frameName } from "../lib/pipeline";

interface Props {
  output: StageOutput;
}

export function FramePlayer({ output }: Props) {
  const { dir, fps, frameCount } = output;
  const [currentFrame, setCurrentFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const rafRef = useRef<number>(0);
  const lastTimeRef = useRef<number>(0);

  const ext = output.type === "svgs" ? "svg" : "png";
  const interval = 1000 / (fps || 10);

  // Animation loop
  useEffect(() => {
    if (!playing || !frameCount) return;

    const tick = (time: number) => {
      if (time - lastTimeRef.current >= interval) {
        lastTimeRef.current = time;
        setCurrentFrame((prev) => (prev + 1) % frameCount);
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    lastTimeRef.current = performance.now();
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [playing, frameCount, interval]);

  const toggle = useCallback(() => setPlaying((p) => !p), []);

  const scrub = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setCurrentFrame(Number(e.target.value));
      setPlaying(false);
    },
    []
  );

  if (!dir || !frameCount) return null;

  const src = `/output/${dir}/${frameName(currentFrame, ext)}`;

  return (
    <div className="frame-player">
      <img src={src} className="frame-player-image" />
      <div className="frame-player-controls">
        <button className="frame-player-btn" onClick={toggle}>
          {playing ? "Pause" : "Play"}
        </button>
        <input
          type="range"
          className="frame-player-scrubber"
          min={0}
          max={frameCount - 1}
          value={currentFrame}
          onChange={scrub}
        />
        <span className="frame-player-counter">
          {currentFrame + 1} / {frameCount}
        </span>
      </div>
    </div>
  );
}
