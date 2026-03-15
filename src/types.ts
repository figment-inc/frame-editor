export interface FrameData {
  index: number;
  timestamp: number; // seconds
  thumbnailUrl: string; // blob URL
  deleted: boolean;
}

export interface VideoMeta {
  objectUrl: string;
  duration: number;
  width: number;
  height: number;
  name: string;
}

export interface SkipRange {
  start: number;
  end: number;
}

/** Passed between pipeline stages */
export interface StageOutput {
  type: "video" | "frames" | "svgs";
  url?: string;
  dir?: string;
  fps: number;
  width: number;
  height: number;
  frameCount?: number;
  params?: Record<string, unknown>;
}
