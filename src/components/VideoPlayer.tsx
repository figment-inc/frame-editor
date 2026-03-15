import { useRef, useEffect, useCallback, useState } from "react";
import type { FrameData, VideoMeta, SkipRange } from "../types";
import { useEditedPlayback } from "../hooks/useEditedPlayback";

interface Props {
  video: VideoMeta;
  displayedFrames: FrameData[];
  skipRanges: SkipRange[];
  nativeFps: number;
  displayFps: number;
  seekTo: number | null;
}

export function VideoPlayer({
  video,
  displayedFrames,
  skipRanges,
  nativeFps,
  displayFps,
  seekTo,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);

  const isNative = displayFps >= nativeFps;

  const handleStop = useCallback(() => setPlaying(false), []);
  const handleStepTimeUpdate = useCallback(
    (t: number) => setCurrentTime(t),
    []
  );

  useEditedPlayback(
    videoRef,
    displayedFrames,
    skipRanges,
    nativeFps,
    displayFps,
    playing,
    handleStop,
    handleStepTimeUpdate
  );

  // Seek to a specific timestamp when the parent requests it
  useEffect(() => {
    const el = videoRef.current;
    if (!el || seekTo === null || playing) return;
    el.currentTime = seekTo;
    setCurrentTime(seekTo);
  }, [seekTo, playing]);

  // Native video events (only relevant in native playback mode)
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    const onTimeUpdate = () => {
      if (isNative) setCurrentTime(el.currentTime);
    };
    const onEnded = () => setPlaying(false);

    el.addEventListener("timeupdate", onTimeUpdate);
    el.addEventListener("ended", onEnded);
    return () => {
      el.removeEventListener("timeupdate", onTimeUpdate);
      el.removeEventListener("ended", onEnded);
    };
  }, [isNative]);

  // Play button just toggles state — the hook handles el.play()/pause()
  const togglePlay = useCallback(() => {
    setPlaying((p) => !p);
  }, []);

  const handleTimelineClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const el = videoRef.current;
      const timeline = timelineRef.current;
      if (!el || !timeline) return;
      const rect = timeline.getBoundingClientRect();
      const ratio = (e.clientX - rect.left) / rect.width;
      const t = ratio * video.duration;
      el.currentTime = t;
      setCurrentTime(t);
    },
    [video.duration]
  );

  const progress = video.duration > 0 ? currentTime / video.duration : 0;

  return (
    <div className="video-player">
      <video ref={videoRef} src={video.objectUrl} className="video-element" />
      <div className="player-controls">
        <button className="play-button" onClick={togglePlay}>
          {playing ? "\u23F8" : "\u25B6"}
        </button>
        <div
          className="timeline"
          ref={timelineRef}
          onClick={handleTimelineClick}
        >
          <div className="timeline-track">
            {skipRanges.map((range, i) => (
              <div
                key={i}
                className="timeline-skip"
                style={{
                  left: `${(range.start / video.duration) * 100}%`,
                  width: `${((range.end - range.start) / video.duration) * 100}%`,
                }}
              />
            ))}
            <div
              className="timeline-progress"
              style={{ width: `${progress * 100}%` }}
            />
            <div
              className="timeline-cursor"
              style={{ left: `${progress * 100}%` }}
            />
          </div>
        </div>
        <span className="time-display">
          {formatTime(currentTime)} / {formatTime(video.duration)}
        </span>
      </div>
    </div>
  );
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}
