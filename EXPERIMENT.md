# 20260312-frame-editor

## Goal
Browser-based video frame editor. Load a video, see frames in a filmstrip, select frames to delete, play back with deleted sections skipped. Entirely client-side — no server, no ffmpeg.

## Pipeline
1. User drops a video file (MP4, WebM, MOV)
2. Frame extractor seeks through video at 1 fps, captures thumbnails via canvas
3. Thumbnails displayed in a filmstrip grid
4. User clicks frames to toggle deletion
5. Deleted frames are coalesced into skip ranges
6. During playback, a rAF loop jumps past skip ranges

## Key Algorithms & Techniques
- **Frame extraction**: Hidden `<video>` element + sequential seeking + offscreen canvas capture (160px JPEG thumbnails at 0.7 quality)
- **Playback skipping**: `requestAnimationFrame` loop monitors `currentTime` against sorted skip ranges — jumps forward when inside a deleted range. Avoids `timeupdate` event lag (~250ms).
- **Skip range computation**: Coalesces adjacent deleted frames into continuous time ranges

## What Worked

## What Didn't Work

## Output Assessment

## Lessons & Next Steps

## Tools & Cost
- Vite + React 19 + TypeScript
- Zero runtime dependencies beyond React
