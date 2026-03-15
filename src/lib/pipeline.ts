import { saveToProject } from "../exportVideo";

/** Save a manifest.json alongside frames */
export async function saveManifest(
  dir: string,
  data: Record<string, unknown>
): Promise<void> {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  await saveToProject(blob, `${dir}/manifest.json`);
}

/** Pad frame number to 4 digits */
export function frameName(index: number, ext: string): string {
  return `frame-${String(index + 1).padStart(4, "0")}.${ext}`;
}

/** Extract frames from a video URL, calling onFrame for each */
export async function extractVideoFrames(
  videoUrl: string,
  fps: number,
  onFrame: (
    canvas: HTMLCanvasElement,
    ctx: CanvasRenderingContext2D,
    index: number,
    total: number
  ) => Promise<void>
): Promise<{ width: number; height: number; frameCount: number }> {
  const video = document.createElement("video");
  video.src = videoUrl;
  video.muted = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";

  await new Promise<void>((r) =>
    video.addEventListener("loadeddata", () => r(), { once: true })
  );

  let duration = video.duration;
  if (!isFinite(duration)) {
    video.currentTime = 1e10;
    await new Promise<void>((r) =>
      video.addEventListener("seeked", () => r(), { once: true })
    );
    duration = video.duration;
    video.currentTime = 0;
    await new Promise<void>((r) =>
      video.addEventListener("seeked", () => r(), { once: true })
    );
  }

  const { videoWidth: width, videoHeight: height } = video;
  const totalFrames = Math.max(1, Math.floor(duration * fps));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  for (let i = 0; i < totalFrames; i++) {
    const timestamp = Math.min(i / fps, duration - 0.01);
    video.currentTime = timestamp;
    await new Promise<void>((r) =>
      video.addEventListener("seeked", () => r(), { once: true })
    );
    ctx.drawImage(video, 0, 0, width, height);
    await onFrame(canvas, ctx, i, totalFrames);
  }

  return { width, height, frameCount: totalFrames };
}
