"use client";
// ============================================================
// FilePreview — renders a preview for any supported file type
// ============================================================
//
// Usage:
//   <FilePreview filePath="/abs/path/to/file.png" fileType="image" />
//   <FilePreview filePath="/abs/path/to/doc.pdf" fileType="pdf" />
//
// Supported types: image, pdf, audio, video, text, html, code, docx, webpage, unknown

import { useEffect, useState, useRef } from "react";
import {
  FileText,
  FileImage,
  Music,
  Film,
  Globe,
  FileCode2,
  File,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { fetchFileBlobUrl } from "@/lib/api";

interface FilePreviewProps {
  filePath: string;
  fileType: string;
  /** Optional text content (from content_text in metadata) — used for text/code/html fallback */
  contentText?: string;
  /** Max height for the preview container */
  maxHeight?: number;
  /** Compact mode — smaller preview for inline use */
  compact?: boolean;
}

/** Map file_type → fallback icon */
const TYPE_ICONS: Record<string, React.ElementType> = {
  text: FileText,
  pdf: FileText,
  image: FileImage,
  audio: Music,
  video: Film,
  code: FileCode2,
  html: Globe,
  webpage: Globe,
  docx: FileText,
  unknown: File,
};

/** Types that can be rendered as a blob preview */
const BLOB_TYPES = new Set(["image", "pdf", "audio", "video"]);

export default function FilePreview({
  filePath,
  fileType,
  contentText,
  maxHeight = 400,
  compact = false,
}: FilePreviewProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  // Fetch blob for binary file types
  useEffect(() => {
    if (!filePath || !BLOB_TYPES.has(fileType)) return;

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError(null);

    fetchFileBlobUrl(filePath)
      .then((url) => {
        blobUrlRef.current = url;
        setBlobUrl(url);
      })
      .catch((e) => {
        setError(e.message || "Failed to load file");
      })
      .finally(() => setLoading(false));

    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, [filePath, fileType]);

  // Loading state
  if (loading) {
    return (
      <div
        className="flex items-center justify-center rounded-lg bg-black/30 border border-white/10 p-6"
        style={{ minHeight: compact ? 80 : 120 }}
      >
        <Loader2
          size={compact ? 16 : 24}
          className="animate-spin text-[#76b900]"
        />
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div
        className="flex flex-col items-center justify-center gap-2 rounded-lg bg-black/30 border border-red-500/20 p-4 text-center"
        style={{ minHeight: compact ? 60 : 80 }}
      >
        <AlertCircle size={compact ? 14 : 18} className="text-red-400" />
        <span className="text-[10px] text-red-400">{error}</span>
      </div>
    );
  }

  // ── Image preview ──
  if (fileType === "image" && blobUrl) {
    return (
      <div
        className="rounded-lg overflow-hidden bg-black/30 border border-white/10"
        style={{ maxHeight }}
      >
        <img
          src={blobUrl}
          alt={filePath.split("/").pop() || "image"}
          className="w-full h-auto object-contain"
          style={{ maxHeight }}
        />
      </div>
    );
  }

  // ── PDF preview ──
  if (fileType === "pdf" && blobUrl) {
    return (
      <div
        className="rounded-lg overflow-hidden bg-black/30 border border-white/10"
        style={{ height: compact ? 200 : maxHeight }}
      >
        <iframe
          src={blobUrl}
          title={filePath.split("/").pop() || "PDF"}
          className="w-full h-full border-0"
          style={{ minHeight: compact ? 200 : maxHeight }}
        />
      </div>
    );
  }

  // ── Audio preview ──
  if (fileType === "audio" && blobUrl) {
    return (
      <div className="rounded-lg bg-black/30 border border-white/10 p-3 flex items-center gap-3">
        <Music size={20} className="text-purple-400 shrink-0" />
        <audio controls className="w-full h-8" src={blobUrl}>
          Your browser does not support audio playback.
        </audio>
      </div>
    );
  }

  // ── Video preview ──
  if (fileType === "video" && blobUrl) {
    return (
      <div
        className="rounded-lg overflow-hidden bg-black/30 border border-white/10"
        style={{ maxHeight }}
      >
        <video controls className="w-full" style={{ maxHeight }} src={blobUrl}>
          Your browser does not support video playback.
        </video>
      </div>
    );
  }

  // ── Text / Code / HTML / Docx — show content_text ──
  if (contentText) {
    const isCode = fileType === "code" || fileType === "html";
    return (
      <div
        className="rounded-lg bg-black/30 border border-white/10 overflow-hidden flex flex-col"
        style={{ maxHeight }}
      >
        <pre
          className={`flex-1 overflow-y-auto p-3 text-xs leading-relaxed whitespace-pre-wrap scrollbar-thin
          ${isCode ? "font-mono text-green-300" : "font-mono text-gray-300"}`}
        >
          {contentText}
        </pre>
      </div>
    );
  }

  // ── Fallback — icon + filename ──
  const Icon = TYPE_ICONS[fileType] || TYPE_ICONS.unknown;
  return (
    <div
      className="flex flex-col items-center justify-center gap-2 rounded-lg bg-black/30 border border-white/10 p-6"
      style={{ minHeight: compact ? 60 : 100 }}
    >
      <Icon size={compact ? 24 : 36} className="text-gray-500" />
      <span className="text-[10px] text-gray-500 text-center truncate max-w-full">
        {filePath.split("/").pop() || "Unknown file"}
      </span>
      <span className="text-[9px] text-gray-600">No preview available</span>
    </div>
  );
}
