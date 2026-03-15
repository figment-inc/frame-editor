import { useCallback, useRef, useState } from "react";

interface Props {
  onVideoSelected: (file: File) => void;
}

export function VideoDropZone({ onVideoSelected }: Props) {
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const file = e.dataTransfer.files[0];
      if (file?.type.startsWith("video/")) {
        onVideoSelected(file);
      }
    },
    [onVideoSelected]
  );

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) onVideoSelected(file);
    },
    [onVideoSelected]
  );

  return (
    <div
      className={`drop-zone ${dragOver ? "drag-over" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      onClick={() => inputRef.current?.click()}
    >
      <input
        ref={inputRef}
        type="file"
        accept="video/*"
        onChange={handleFileChange}
        hidden
      />
      <div className="drop-zone-content">
        <div className="drop-zone-icon">&#9654;</div>
        <p>Drop a video file here or click to browse</p>
        <p className="drop-zone-hint">MP4, WebM, MOV</p>
      </div>
    </div>
  );
}
