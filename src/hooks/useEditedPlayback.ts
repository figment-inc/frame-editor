import { useEffect, useRef } from "react";
import type { FrameData, SkipRange } from "../types";

export function useEditedPlayback(
  videoRef: React.RefObject<HTMLVideoElement | null>,
  displayedFrames: FrameData[],
  skipRanges: SkipRange[],
  nativeFps: number,
  displayFps: number,
  playing: boolean,
  onStop: () => void,
  onTimeUpdate: (time: number) => void
) {
  const skipRangesRef = useRef(skipRanges);
  skipRangesRef.current = skipRanges;

  const displayedFramesRef = useRef(displayedFrames);
  displayedFramesRef.current = displayedFrames;

  const onStopRef = useRef(onStop);
  onStopRef.current = onStop;

  const onTimeUpdateRef = useRef(onTimeUpdate);
  onTimeUpdateRef.current = onTimeUpdate;

  const isNative = displayFps >= nativeFps;

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !playing) return;

    if (isNative) {
      // Native playback — loop + rAF skip monitor
      el.loop = true;
      el.play();

      let rafId = 0;
      const check = () => {
        if (el.paused) return;
        const t = el.currentTime;
        for (const range of skipRangesRef.current) {
          if (t >= range.start && t < range.end) {
            el.currentTime = range.end;
            break;
          }
        }
        rafId = requestAnimationFrame(check);
      };
      rafId = requestAnimationFrame(check);

      return () => {
        cancelAnimationFrame(rafId);
        el.loop = false;
        if (!el.paused) el.pause();
      };
    } else {
      // Frame-stepping — video stays paused, timer loops through frames
      const frames = displayedFramesRef.current;
      const activeFrames = frames
        .filter((f) => !f.deleted)
        .sort((a, b) => a.timestamp - b.timestamp);

      if (activeFrames.length === 0) {
        onStopRef.current();
        return;
      }

      let idx = activeFrames.findIndex((f) => f.timestamp >= el.currentTime);
      if (idx === -1) idx = 0;

      // Show first frame immediately
      el.currentTime = activeFrames[idx].timestamp;
      onTimeUpdateRef.current(activeFrames[idx].timestamp);
      idx++;

      const intervalMs = 1000 / displayFps;
      const timer = setInterval(() => {
        // Wrap around to loop
        if (idx >= activeFrames.length) {
          idx = 0;
        }
        el.currentTime = activeFrames[idx].timestamp;
        onTimeUpdateRef.current(activeFrames[idx].timestamp);
        idx++;
      }, intervalMs);

      return () => clearInterval(timer);
    }
  }, [playing, isNative, displayFps, videoRef]);
}
