import type { FrameData } from "./types";

export async function exportEditedVideo(
  videoSrc: string,
  activeFrames: FrameData[],
  displayFps: number,
  width: number,
  height: number,
  onProgress: (progress: number) => void
): Promise<Blob> {
  const video = document.createElement("video");
  video.src = videoSrc;
  video.muted = true;
  video.preload = "auto";
  await new Promise<void>((r) => {
    video.addEventListener("loadeddata", () => r(), { once: true });
  });

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  const stream = canvas.captureStream(displayFps);

  // Pick best supported codec
  let mimeType = "video/webm;codecs=vp9";
  if (!MediaRecorder.isTypeSupported(mimeType)) {
    mimeType = "video/webm;codecs=vp8";
    if (!MediaRecorder.isTypeSupported(mimeType)) {
      mimeType = "video/webm";
    }
  }

  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 20_000_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const done = new Promise<void>((r) => {
    recorder.addEventListener("stop", () => r(), { once: true });
  });

  recorder.start();

  const intervalMs = 1000 / displayFps;

  for (let i = 0; i < activeFrames.length; i++) {
    const frame = activeFrames[i];
    video.currentTime = frame.timestamp;
    await new Promise<void>((r) => {
      video.addEventListener("seeked", () => r(), { once: true });
    });
    ctx.drawImage(video, 0, 0, width, height);
    onProgress((i + 1) / activeFrames.length);
    // Hold frame for its duration so MediaRecorder captures at correct timing
    await new Promise((r) => setTimeout(r, intervalMs));
  }

  recorder.stop();
  await done;

  return new Blob(chunks, { type: mimeType.split(";")[0] });
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadUrl(url: string, filename: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * Render a sequence of image URLs (SVG or PNG) into a WebM video.
 */
export async function exportFrameSequence(
  frameUrls: string[],
  fps: number,
  width: number,
  height: number,
  onProgress: (progress: number) => void
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  // Use manual frame capture for precise timing
  const stream = canvas.captureStream(0);
  const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;

  let mimeType = "video/webm;codecs=vp9";
  if (!MediaRecorder.isTypeSupported(mimeType)) {
    mimeType = "video/webm;codecs=vp8";
    if (!MediaRecorder.isTypeSupported(mimeType)) {
      mimeType = "video/webm";
    }
  }

  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 20_000_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const done = new Promise<void>((r) => {
    recorder.addEventListener("stop", () => r(), { once: true });
  });

  recorder.start();

  const intervalMs = 1000 / fps;

  for (let i = 0; i < frameUrls.length; i++) {
    const img = await loadImage(frameUrls[i]);
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    track.requestFrame();
    onProgress((i + 1) / frameUrls.length);
    await new Promise((r) => setTimeout(r, intervalMs));
  }

  recorder.stop();
  await done;

  return new Blob(chunks, { type: mimeType.split(";")[0] });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** POST a blob to the dev server and get back a public URL */
export async function saveToProject(
  blob: Blob,
  filename: string
): Promise<string> {
  const res = await fetch("/api/save", {
    method: "POST",
    headers: { "x-filename": filename },
    body: blob,
  });
  if (!res.ok) throw new Error(`Save failed: ${res.status}`);
  const { url } = await res.json();
  return url as string;
}
