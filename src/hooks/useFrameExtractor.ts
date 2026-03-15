import { useState, useCallback } from "react";
import type { FrameData, VideoMeta } from "../types";

interface ExtractionState {
  status: "idle" | "extracting" | "done";
  progress: number; // 0–1
  frames: FrameData[];
  video: VideoMeta | null;
}

type ProgressCallback = (progress: number, frames: FrameData[]) => void;

// Seek-based fps for longer videos
function chooseFps(duration: number): number {
  if (duration <= 60) return 8;
  if (duration <= 300) return 4;
  return 2;
}

export function useFrameExtractor() {
  const [state, setState] = useState<ExtractionState>({
    status: "idle",
    progress: 0,
    frames: [],
    video: null,
  });

  const extractFromSource = useCallback(async (src: string, name: string) => {
    const video = document.createElement("video");
    video.src = src;
    video.muted = true;
    video.preload = "auto";
    video.crossOrigin = "anonymous";

    await waitForEvent(video, "loadeddata");

    // Some formats report Infinity duration initially
    let duration = video.duration;
    if (!isFinite(duration)) {
      video.currentTime = 1e10;
      await waitForEvent(video, "seeked");
      duration = video.duration;
      video.currentTime = 0;
      await waitForEvent(video, "seeked");
    }

    if (!isFinite(duration) || duration <= 0) {
      throw new Error("Could not determine video duration");
    }

    const meta: VideoMeta = {
      objectUrl: src,
      duration,
      width: video.videoWidth,
      height: video.videoHeight,
      name,
    };

    setState({ status: "extracting", progress: 0, frames: [], video: meta });

    const thumbWidth = 160;
    const thumbHeight = Math.round((meta.height / meta.width) * thumbWidth);
    const canvas = document.createElement("canvas");
    canvas.width = thumbWidth;
    canvas.height = thumbHeight;
    const ctx = canvas.getContext("2d")!;

    const onProgress: ProgressCallback = (progress, frames) => {
      setState((prev) => ({ ...prev, progress, frames }));
    };

    const canUseNative = "requestVideoFrameCallback" in video;

    if (canUseNative && duration <= 30) {
      await extractNative(video, ctx, canvas, duration, onProgress);
    } else {
      const fps = chooseFps(duration);
      await extractBySeeking(video, ctx, canvas, duration, fps, onProgress);
    }

    setState((prev) => ({ ...prev, status: "done", progress: 1 }));
  }, []);

  const extract = useCallback(
    (file: File) => {
      const objectUrl = URL.createObjectURL(file);
      return extractFromSource(objectUrl, file.name);
    },
    [extractFromSource]
  );

  const extractFromUrl = useCallback(
    (url: string, name?: string) => {
      const filename = name ?? url.split("/").pop() ?? "video";
      return extractFromSource(url, filename);
    },
    [extractFromSource]
  );

  return { ...state, extract, extractFromUrl };
}

/**
 * Play the video at 1x and capture every decoded frame via
 * requestVideoFrameCallback. Gives true native-framerate extraction.
 */
async function extractNative(
  video: HTMLVideoElement,
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  duration: number,
  onProgress: ProgressCallback
): Promise<void> {
  video.currentTime = 0;
  await waitForEvent(video, "seeked");

  const frames: FrameData[] = [];

  return new Promise<void>((resolve) => {
    let index = 0;
    let resolved = false;

    const finish = () => {
      if (resolved) return;
      resolved = true;
      video.pause();
      resolve();
    };

    const onFrame = (
      _now: DOMHighResTimeStamp,
      metadata: VideoFrameCallbackMetadata
    ) => {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      // toDataURL is synchronous — safe to call inside the frame callback
      // so we don't lose the canvas contents to the next frame
      const thumbnailUrl = canvas.toDataURL("image/jpeg", 0.7);

      frames.push({
        index,
        timestamp: metadata.mediaTime,
        thumbnailUrl,
        deleted: false,
      });
      index++;

      onProgress(
        Math.min(metadata.mediaTime / duration, 0.99),
        [...frames]
      );

      if (!video.ended) {
        video.requestVideoFrameCallback(onFrame);
      } else {
        finish();
      }
    };

    video.requestVideoFrameCallback(onFrame);
    video.addEventListener("ended", () => setTimeout(finish, 50), {
      once: true,
    });
    video.play();
  });
}

/**
 * Seek to each timestamp and capture. Works for any video length
 * but only samples at the given fps (not every native frame).
 */
async function extractBySeeking(
  video: HTMLVideoElement,
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  duration: number,
  fps: number,
  onProgress: ProgressCallback
): Promise<void> {
  const interval = 1 / fps;
  const totalFrames = Math.max(1, Math.floor(duration * fps));
  const frames: FrameData[] = [];

  for (let i = 0; i < totalFrames; i++) {
    const timestamp = Math.min(i * interval, duration - 0.01);
    video.currentTime = timestamp;
    await waitForEvent(video, "seeked");

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await canvasToBlob(canvas);
    const thumbnailUrl = URL.createObjectURL(blob);

    frames.push({
      index: i,
      timestamp,
      thumbnailUrl,
      deleted: false,
    });

    onProgress((i + 1) / totalFrames, [...frames]);
  }
}

function waitForEvent(el: HTMLVideoElement, event: string): Promise<void> {
  return new Promise((resolve) => {
    el.addEventListener(event, () => resolve(), { once: true });
  });
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Canvas toBlob failed"));
      },
      "image/jpeg",
      0.7
    );
  });
}
