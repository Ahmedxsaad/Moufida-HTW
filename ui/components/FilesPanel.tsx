"use client";
// ============================================================
// FilesPanel — full-featured file browser with backend integration
// ============================================================

import React, { useEffect, useState, useMemo, useCallback } from "react";
import {
  Search,
  Grid3X3,
  List,
  ArrowUpDown,
  FolderOpen,
  FileText,
  FileImage,
  FileVideo,
  FileCode2,
  FileArchive,
  File,
  Music,
  Globe,
  Link as LinkIcon,
  RefreshCw,
  Loader2,
  Plus,
  ArrowLeft,
  Eye,
} from "lucide-react";
import { useBackendStore, useGraphStore } from "@/lib/store";
import { fetchFiles, ingestDirectory, ingestUrl, addWatchedDir, fetchWatchedDirs, fetchFileDetail } from "@/lib/api";
import type { IndexedFile } from "@/lib/types";

type ViewMode = "grid" | "list";
type SortKey = "name" | "type" | "size";

const FILE_ICONS: Record<string, React.ElementType> = {
  text: FileText,
  pdf: FileText,
  image: FileImage,
  audio: Music,
  video: FileVideo,
  code: FileCode2,
  html: Globe,
  webpage: LinkIcon,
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

export default function FilesPanel() {
  const { files, setFiles, connected, watchedDirs, setWatchedDirs } = useBackendStore();
  const focusNode = useGraphStore((s) => s.focusNode);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [newDirPath, setNewDirPath] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [isIngesting, setIsIngesting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showAddDir, setShowAddDir] = useState(false);
  const [showAddUrl, setShowAddUrl] = useState(false);
  const [selectedFile, setSelectedFile] = useState<IndexedFile | null>(null);
  const [fileDetail, setFileDetail] = useState<Record<string, unknown> | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  // Load file detail when a file is selected
  const handleViewFile = useCallback(async (file: IndexedFile) => {
    setSelectedFile(file);
    if (file.qdrant_id) {
      setIsLoadingDetail(true);
      try {
        const detail = await fetchFileDetail(file.qdrant_id);
        setFileDetail(detail);
      } catch {
        setFileDetail(null);
      } finally {
        setIsLoadingDetail(false);
      }
    }
  }, []);

  // Load files and watched dirs on mount
  useEffect(() => {
    fetchFiles().then(setFiles).catch(() => {});
    fetchWatchedDirs().then(setWatchedDirs).catch(() => {});
  }, [setFiles, setWatchedDirs]);

  // Filter + sort
  const displayed = useMemo(() => {
    let list = [...files];

    if (typeFilter !== "all") {
      list = list.filter((f) => f.file_type === typeFilter);
    }

    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (f) =>
          f.name.toLowerCase().includes(q) ||
          f.path.toLowerCase().includes(q) ||
          (f.summary || "").toLowerCase().includes(q),
      );
    }

    list.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "name":
          cmp = a.name.localeCompare(b.name);
          break;
        case "size":
          cmp = (a.file_size || 0) - (b.file_size || 0);
          break;
        case "type":
          cmp = (a.file_type || "").localeCompare(b.file_type || "");
          break;
      }
      return sortOrder === "asc" ? cmp : -cmp;
    });

    return list;
  }, [files, search, typeFilter, sortKey, sortOrder]);

  // Get unique types for filter
  const fileTypes = useMemo(() => {
    const types = new Set(files.map((f) => f.file_type));
    return Array.from(types).sort();
  }, [files]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortOrder((o) => (o === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortOrder("asc");
    }
  };

  const handleIngestDir = useCallback(async () => {
    if (!newDirPath.trim()) return;
    setIsIngesting(true);
    try {
      await addWatchedDir(newDirPath.trim());
      await ingestDirectory(newDirPath.trim());
      const updatedFiles = await fetchFiles();
      setFiles(updatedFiles);
      const dirs = await fetchWatchedDirs();
      setWatchedDirs(dirs);
      setNewDirPath("");
      setShowAddDir(false);
    } catch (err) {
      console.error("Ingest failed:", err);
    } finally {
      setIsIngesting(false);
    }
  }, [newDirPath, setFiles, setWatchedDirs]);

  const handleIngestUrl = useCallback(async () => {
    if (!newUrl.trim()) return;
    setIsIngesting(true);
    try {
      await ingestUrl(newUrl.trim());
      const updatedFiles = await fetchFiles();
      setFiles(updatedFiles);
      setNewUrl("");
      setShowAddUrl(false);
    } catch (err) {
      console.error("URL ingest failed:", err);
    } finally {
      setIsIngesting(false);
    }
  }, [newUrl, setFiles]);

  const refreshFiles = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const updatedFiles = await fetchFiles();
      setFiles(updatedFiles);
    } finally {
      setIsRefreshing(false);
    }
  }, [setFiles]);

  // ═══ File Detail View ═══
  if (selectedFile) {
    const Icon = FILE_ICONS[selectedFile.file_type] || FILE_ICONS.unknown;
    const dotColor = FILE_DOT_COLORS[selectedFile.file_type] || FILE_DOT_COLORS.unknown;
    const contentText = fileDetail ? String(fileDetail.content_text || "") : "";
    const summary = fileDetail ? String(fileDetail.summary || selectedFile.summary || "") : selectedFile.summary || "";

    return (
      <div className="flex h-full flex-col gap-3">
        {/* Back button + header */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => { setSelectedFile(null); setFileDetail(null); }}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white transition cursor-pointer"
            aria-label="Back to file list"
          >
            <ArrowLeft size={16} />
          </button>
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Icon size={20} className="shrink-0 text-gray-400" />
            <h2 className="text-lg font-bold text-white truncate">{selectedFile.name}</h2>
          </div>
        </div>

        {/* File metadata */}
        <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
            <div className="text-gray-500">Type</div>
            <div className="flex items-center gap-1.5 text-gray-300">
              <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
              {selectedFile.file_type}
            </div>
            <div className="text-gray-500">Size</div>
            <div className="text-gray-300">{selectedFile.file_size ? formatBytes(selectedFile.file_size) : "—"}</div>
            <div className="text-gray-500">Path</div>
            <div className="text-gray-300 truncate font-mono text-[10px]" title={selectedFile.path}>{selectedFile.path}</div>
            {selectedFile.created_at && (
              <>
                <div className="text-gray-500">Created</div>
                <div className="text-gray-300">{new Date(selectedFile.created_at).toLocaleDateString()}</div>
              </>
            )}
            {selectedFile.qdrant_id !== undefined && (
              <>
                <div className="text-gray-500">Qdrant ID</div>
                <div className="text-gray-300 font-mono">{selectedFile.qdrant_id}</div>
              </>
            )}
          </div>
        </div>

        {/* Summary */}
        {summary && (
          <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3">
            <div className="text-[10px] text-gray-500 mb-1.5 uppercase tracking-wider">Summary</div>
            <p className="text-xs text-gray-300 leading-relaxed whitespace-pre-wrap">{summary}</p>
          </div>
        )}

        {/* Loading */}
        {isLoadingDetail && (
          <div className="flex items-center justify-center py-8">
            <Loader2 size={20} className="animate-spin text-purple-400" />
          </div>
        )}

        {/* Content preview */}
        {!isLoadingDetail && contentText && (
          <div className="flex-1 min-h-0 rounded-xl border border-white/10 bg-black/40 flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2 border-b border-white/10">
              <div className="text-[10px] text-gray-500 uppercase tracking-wider">Content</div>
              <span className="text-[10px] text-gray-600">{contentText.length.toLocaleString()} chars</span>
            </div>
            <pre className="flex-1 overflow-y-auto p-4 text-xs text-gray-300 leading-relaxed whitespace-pre-wrap font-mono scrollbar-thin">
              {contentText}
            </pre>
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-2">
          <button
            onClick={() => selectedFile.qdrant_id && focusNode(String(selectedFile.qdrant_id))}
            className="flex items-center gap-1.5 flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-gray-300
                       transition hover:border-purple-400/50 hover:text-purple-300 cursor-pointer justify-center"
          >
            <Eye size={12} /> View in Graph
          </button>
        </div>
      </div>
    );
  }

  // ═══ File List View ═══
  return (
    <div className="flex h-full flex-col gap-3">
      {/* Header + folder bar */}
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-lg font-bold text-white">
          <FolderOpen size={20} className="text-purple-400" />
          Files
        </h2>
        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-500">{files.length} indexed</span>
          <button
            onClick={refreshFiles}
            disabled={isRefreshing}
            className="rounded-lg p-1.5 text-gray-400 transition hover:bg-white/10 hover:text-white disabled:opacity-40 cursor-pointer"
            aria-label="Refresh"
          >
            {isRefreshing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          </button>
        </div>
      </div>

      {/* Watched directories */}
      {watchedDirs.length > 0 && (
        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm">
          <FolderOpen size={16} className="shrink-0 text-purple-400" />
          <span className="truncate font-mono text-xs text-gray-300">
            {watchedDirs.map((d) => d.split("/").pop()).join(", ")}
          </span>
        </div>
      )}

      {/* Action buttons */}
      <div className="flex gap-2">
        <button
          onClick={() => { setShowAddDir(!showAddDir); setShowAddUrl(false); }}
          className="flex items-center gap-1 flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-gray-300
                     transition hover:border-purple-400/50 hover:text-purple-300 cursor-pointer"
        >
          <Plus size={12} /> Directory
        </button>
        <button
          onClick={() => { setShowAddUrl(!showAddUrl); setShowAddDir(false); }}
          className="flex items-center gap-1 flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-gray-300
                     transition hover:border-purple-400/50 hover:text-purple-300 cursor-pointer"
        >
          <Plus size={12} /> URL
        </button>
      </div>

      {/* Add directory form */}
      {showAddDir && (
        <div className="flex gap-2">
          <input
            value={newDirPath}
            onChange={(e) => setNewDirPath(e.target.value)}
            placeholder="/path/to/directory"
            className="flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white
                       placeholder-gray-500 outline-none focus:border-purple-400/50"
          />
          <button
            onClick={handleIngestDir}
            disabled={isIngesting || !newDirPath.trim()}
            className="rounded-lg bg-purple-500 px-3 py-2 text-xs font-semibold text-white
                       hover:bg-purple-600 disabled:opacity-30 cursor-pointer"
          >
            {isIngesting ? <Loader2 size={14} className="animate-spin" /> : "Ingest"}
          </button>
        </div>
      )}

      {/* Add URL form */}
      {showAddUrl && (
        <div className="flex gap-2">
          <input
            value={newUrl}
            onChange={(e) => setNewUrl(e.target.value)}
            placeholder="https://example.com"
            className="flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white
                       placeholder-gray-500 outline-none focus:border-purple-400/50"
          />
          <button
            onClick={handleIngestUrl}
            disabled={isIngesting || !newUrl.trim()}
            className="rounded-lg bg-purple-500 px-3 py-2 text-xs font-semibold text-white
                       hover:bg-purple-600 disabled:opacity-30 cursor-pointer"
          >
            {isIngesting ? <Loader2 size={14} className="animate-spin" /> : "Ingest"}
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Search */}
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search files…"
            className="w-full rounded-lg border border-white/10 bg-[#1a1a1a] py-2 pl-9 pr-3 text-sm text-white
                       placeholder-gray-500 outline-none transition focus:border-purple-400/50"
          />
        </div>

        {/* Type filter */}
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-lg border border-white/10 bg-[#1a1a1a] px-3 py-2 text-xs text-gray-300 outline-none cursor-pointer appearance-none"
          style={{ colorScheme: 'dark' }}
        >
          <option value="all">All Types</option>
          {fileTypes.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>

        {/* View toggle */}
        <div className="flex rounded-lg border border-white/10">
          <button
            onClick={() => setViewMode("grid")}
            className={`p-2 cursor-pointer ${viewMode === "grid" ? "text-purple-400" : "text-gray-500 hover:text-white"}`}
            aria-label="Grid view"
          >
            <Grid3X3 size={14} />
          </button>
          <button
            onClick={() => setViewMode("list")}
            className={`p-2 cursor-pointer ${viewMode === "list" ? "text-purple-400" : "text-gray-500 hover:text-white"}`}
            aria-label="List view"
          >
            <List size={14} />
          </button>
        </div>
      </div>

      {/* Sort bar (list view) */}
      {viewMode === "list" && (
        <div className="grid grid-cols-[1fr_70px_70px] gap-2 border-b border-white/10 pb-1 text-xs text-gray-500">
          {(["name", "size", "type"] as SortKey[]).map((key) => (
            <button
              key={key}
              onClick={() => toggleSort(key)}
              className="flex items-center gap-1 capitalize hover:text-white cursor-pointer"
            >
              {key}
              {sortKey === key && <ArrowUpDown size={10} className="text-purple-400" />}
            </button>
          ))}
        </div>
      )}

      {/* Stats */}
      <div className="flex items-center justify-between text-xs text-gray-500">
        <span>{displayed.length} / {files.length} files</span>
      </div>

      {/* File list / grid */}
      <div
        className={`flex-1 overflow-y-auto pr-1 scrollbar-thin ${
          viewMode === "grid" ? "grid grid-cols-2 gap-2 content-start" : "flex flex-col gap-1"
        }`}
      >
        {displayed.length === 0 ? (
          <div className="col-span-2 flex flex-col items-center justify-center py-12 text-center">
            <FolderOpen size={48} className="text-gray-600 mb-3" />
            <p className="text-sm text-gray-500">No indexed files yet</p>
            <p className="text-xs text-gray-600 mt-1">Add a directory or URL to get started</p>
          </div>
        ) : (
          displayed.map((file, i) => {
            const Icon = FILE_ICONS[file.file_type] || FILE_ICONS.unknown;
            const dotColor = FILE_DOT_COLORS[file.file_type] || FILE_DOT_COLORS.unknown;

            if (viewMode === "grid") {
              return (
                <button
                  key={i}
                  onClick={() => handleViewFile(file)}
                  className="flex flex-col items-center gap-2 rounded-xl border border-white/5 bg-white/[0.02]
                             p-3 text-center transition hover:border-purple-400/30 hover:bg-white/5 cursor-pointer"
                >
                  <Icon size={28} className="text-gray-400" />
                  <span className="w-full truncate text-xs font-medium text-white" title={file.name}>
                    {file.name}
                  </span>
                  <div className="flex items-center gap-2 text-[10px] text-gray-500">
                    <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
                    <span>{file.file_size ? formatBytes(file.file_size) : file.file_type}</span>
                  </div>
                </button>
              );
            }

            // List view
            return (
              <button
                key={i}
                onClick={() => handleViewFile(file)}
                className="w-full text-left grid grid-cols-[1fr_70px_70px] items-center gap-2 rounded-lg px-2 py-1.5
                           text-xs transition hover:bg-white/5 group cursor-pointer"
              >
                <div className="flex items-center gap-2 truncate">
                  <Icon size={14} className="shrink-0 text-gray-400" />
                  <span className="truncate text-white group-hover:text-purple-300 transition-colors" title={file.path}>
                    {file.name}
                  </span>
                </div>
                <span className="text-gray-400">{file.file_size ? formatBytes(file.file_size) : "—"}</span>
                <span className="flex items-center gap-1">
                  <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
                  <span className="text-gray-500">{file.file_type}</span>
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
