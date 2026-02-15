"use client";
// ============================================================
// FileViewer — reusable component that takes a file path and
// displays full metadata + file preview.
// Used in GraphPanel (view file from node) and FilesPanel.
// ============================================================

import { useEffect, useState, useCallback } from "react";
import {
  ArrowLeft,
  FileText,
  FileImage,
  Music,
  Film,
  FileCode2,
  Globe,
  File,
  Eye,
  Loader2,
  FolderOpen,
} from "lucide-react";
import { fetchFileDetail, fetchFiles } from "@/lib/api";
import FilePreview from "@/components/FilePreview";
import type { IndexedFile } from "@/lib/types";

const FILE_ICONS: Record<string, React.ElementType> = {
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

const FILE_DOT_COLORS: Record<string, string> = {
  text: "bg-blue-400",
  pdf: "bg-red-400",
  image: "bg-pink-400",
  audio: "bg-violet-400",
  video: "bg-indigo-400",
  code: "bg-purple-500",
  html: "bg-cyan-400",
  webpage: "bg-teal-400",
  docx: "bg-blue-500",
  unknown: "bg-gray-400",
};

function formatBytes(bytes: number): string {
  if (!bytes || bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

interface FileViewerProps {
  /** Absolute path of the file to view */
  filePath: string;
  /** file_type hint (image, pdf, audio, etc.) — will be resolved from metadata if omitted */
  fileType?: string;
  /** Called when user clicks the back button */
  onBack: () => void;
  /** Optional: jump to graph node */
  onViewInGraph?: (nodeId: string) => void;
}

export default function FileViewer({
  filePath,
  fileType: fileTypeProp,
  onBack,
  onViewInGraph,
}: FileViewerProps) {
  const [loading, setLoading] = useState(true);
  const [meta, setMeta] = useState<Record<string, unknown> | null>(null);
  const [fileInfo, setFileInfo] = useState<IndexedFile | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resolvedType = (meta?.file_type as string) || fileTypeProp || "unknown";
  const Icon = FILE_ICONS[resolvedType] || FILE_ICONS.unknown;
  const dotColor = FILE_DOT_COLORS[resolvedType] || FILE_DOT_COLORS.unknown;

  // Resolve file metadata from the backend by matching path
  const loadFile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // First find the file in indexed files by path
      const allFiles = await fetchFiles();
      const match = allFiles.find(
        (f) => f.path === filePath || f.path.endsWith(filePath.split("/").pop() || "__none__"),
      );

      if (match) {
        setFileInfo(match);
        // Load full detail from qdrant_id
        if (match.qdrant_id) {
          try {
            const detail = await fetchFileDetail(match.qdrant_id);
            setMeta(detail);
          } catch {
            // metadata detail not available
          }
        }
      } else {
        // File not found in index — still show what we can
        setFileInfo({
          path: filePath,
          name: filePath.split("/").pop() || "unknown",
          file_type: fileTypeProp || "unknown",
        });
      }
    } catch (e) {
      setError("Failed to load file information");
    } finally {
      setLoading(false);
    }
  }, [filePath, fileTypeProp]);

  useEffect(() => {
    loadFile();
  }, [loadFile]);

  const fileName = fileInfo?.name || filePath.split("/").pop() || "Unknown";
  const contentText = meta ? String(meta.content_text || "") : "";
  const summary = (meta?.summary as string) || fileInfo?.summary || "";
  const qdrantId = fileInfo?.qdrant_id ?? (meta?.qdrant_id as number | undefined);

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Back button + header */}
      <div className="flex items-center gap-3">
        <button
          onClick={onBack}
          className="rounded-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white transition cursor-pointer"
          aria-label="Back"
        >
          <ArrowLeft size={16} />
        </button>
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Icon size={20} className="shrink-0 text-gray-400" />
          <h2 className="text-lg font-bold text-white truncate">{fileName}</h2>
        </div>
      </div>

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 size={20} className="animate-spin text-purple-400" />
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="rounded-lg border border-red-500/20 bg-red-500/5 px-3 py-2 text-xs text-red-400">
          {error}
        </div>
      )}

      {!loading && !error && (
        <>
          {/* File metadata */}
          <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
              <div className="text-gray-500">Type</div>
              <div className="flex items-center gap-1.5 text-gray-300">
                <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
                {resolvedType}
              </div>
              <div className="text-gray-500">Size</div>
              <div className="text-gray-300">
                {fileInfo?.file_size ? formatBytes(fileInfo.file_size) : "—"}
              </div>
              <div className="text-gray-500">Path</div>
              <div className="text-gray-300 truncate font-mono text-[10px]" title={filePath}>
                {filePath}
              </div>
              {fileInfo?.created_at && (
                <>
                  <div className="text-gray-500">Created</div>
                  <div className="text-gray-300">
                    {new Date(fileInfo.created_at).toLocaleDateString()}
                  </div>
                </>
              )}
              {qdrantId !== undefined && (
                <>
                  <div className="text-gray-500">Qdrant ID</div>
                  <div className="text-gray-300 font-mono">{qdrantId}</div>
                </>
              )}
            </div>
          </div>

          {/* Summary */}
          {summary && (
            <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3">
              <div className="text-[10px] text-gray-500 mb-1.5 uppercase tracking-wider">
                Summary
              </div>
              <p className="text-xs text-gray-300 leading-relaxed whitespace-pre-wrap">
                {summary}
              </p>
            </div>
          )}

          {/* File Preview */}
          <div className="flex-1 min-h-0 overflow-hidden">
            <FilePreview
              filePath={filePath}
              fileType={resolvedType}
              contentText={contentText}
              maxHeight={360}
            />
          </div>

          {/* Actions */}
          <div className="flex gap-2">
            {onViewInGraph && qdrantId !== undefined && (
              <button
                onClick={() => onViewInGraph(String(qdrantId))}
                className="flex items-center gap-1.5 flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-gray-300
                           transition hover:border-purple-400/50 hover:text-purple-300 cursor-pointer justify-center"
              >
                <Eye size={12} /> View in Graph
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
