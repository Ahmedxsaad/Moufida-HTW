"use client";
// ============================================================
// SearchPanel — Full semantic search UI backed by Search Service
// ============================================================

import { useState, useCallback } from "react";
import {
  Search,
  Loader2,
  FileText,
  FileImage,
  Music,
  Film,
  FileCode2,
  Globe,
  File,
  Sparkles,
  Clock,
  Filter,
  Eye,
  Zap,
} from "lucide-react";
import {
  searchServiceSearch,
  searchServiceAgentSearch,
} from "@/lib/api";
import type { SearchServiceResult, SearchServiceResponse } from "@/lib/types";
import { useGraphStore } from "@/lib/store";
import FileViewer from "@/components/FileViewer";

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

const SCORE_COLORS = [
  { min: 0.8, bg: "bg-green-500/20", text: "text-green-400", border: "border-green-500/30" },
  { min: 0.6, bg: "bg-yellow-500/15", text: "text-yellow-400", border: "border-yellow-500/30" },
  { min: 0.4, bg: "bg-orange-500/15", text: "text-orange-400", border: "border-orange-500/30" },
  { min: 0, bg: "bg-gray-500/15", text: "text-gray-400", border: "border-gray-500/30" },
];

function scoreStyle(score: number) {
  return SCORE_COLORS.find((s) => score >= s.min) || SCORE_COLORS[3];
}

type SearchMode = "basic" | "agent";

export default function SearchPanel() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchServiceResult[]>([]);
  const [response, setResponse] = useState<SearchServiceResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<SearchMode>("basic");
  const [limit, setLimit] = useState(20);
  const [fileTypeFilter, setFileTypeFilter] = useState<string>("");
  const [threshold, setThreshold] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  const [viewingFile, setViewingFile] = useState<{ path: string; type: string } | null>(null);
  const focusNode = useGraphStore((s) => s.focusNode);

  const handleSearch = useCallback(async () => {
    if (!query.trim()) return;
    setLoading(true);
    setError(null);
    setResults([]);
    setResponse(null);

    try {
      const opts = {
        limit,
        file_type: fileTypeFilter || undefined,
        score_threshold: threshold > 0 ? threshold : undefined,
        with_explanation: true,
      };

      let data: SearchServiceResponse;
      if (mode === "agent") {
        data = await searchServiceAgentSearch(query, opts);
      } else {
        data = await searchServiceSearch(query, opts);
      }
      setResults(data.results || []);
      setResponse(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Search failed");
    } finally {
      setLoading(false);
    }
  }, [query, mode, limit, fileTypeFilter, threshold]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSearch();
      }
    },
    [handleSearch],
  );

  // File viewer sub-screen
  if (viewingFile) {
    return (
      <FileViewer
        filePath={viewingFile.path}
        fileType={viewingFile.type}
        onBack={() => setViewingFile(null)}
        onViewInGraph={(nodeId) => {
          setViewingFile(null);
          focusNode(nodeId);
        }}
      />
    );
  }

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Header */}
      <h2 className="flex items-center gap-2 text-lg font-bold text-white">
        <Search size={20} className="text-purple-400" />
        Semantic Search
      </h2>

      {/* Mode tabs */}
      <div className="flex gap-1 rounded-lg border border-white/10 bg-white/[0.03] p-1">
        <button
          onClick={() => setMode("basic")}
          className={`flex-1 flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer
            ${mode === "basic" ? "bg-purple-500/20 text-purple-300 border border-purple-500/40" : "text-gray-400 hover:text-white hover:bg-white/5"}`}
        >
          <Search size={12} /> Basic
        </button>
        <button
          onClick={() => setMode("agent")}
          className={`flex-1 flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer
            ${mode === "agent" ? "bg-purple-500/20 text-purple-300 border border-purple-500/40" : "text-gray-400 hover:text-white hover:bg-white/5"}`}
        >
          <Sparkles size={12} /> Agent (AI)
        </button>
      </div>

      {/* Search input */}
      <div className="relative">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={mode === "agent" ? "Ask in natural language…" : "Search your knowledge base…"}
          className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 pr-20 text-sm text-white
                     placeholder-gray-500 outline-none transition focus:border-purple-500/50 focus:bg-white/[0.06]"
        />
        <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`rounded-lg p-1.5 text-gray-500 hover:text-white transition cursor-pointer
              ${showFilters ? "text-purple-400 bg-purple-500/10" : ""}`}
          >
            <Filter size={14} />
          </button>
          <button
            onClick={handleSearch}
            disabled={loading || !query.trim()}
            className="rounded-lg bg-purple-500/20 p-1.5 text-purple-300 hover:bg-purple-500/30 transition
                       disabled:opacity-30 cursor-pointer"
          >
            {loading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
          </button>
        </div>
      </div>

      {/* Filters */}
      {showFilters && (
        <div className="grid grid-cols-3 gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-[11px]">
          <label className="flex flex-col gap-1">
            <span className="text-gray-500">Limit</span>
            <input
              type="number"
              value={limit}
              onChange={(e) => setLimit(Math.max(1, Math.min(100, Number(e.target.value))))}
              className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-white text-xs outline-none"
              min={1}
              max={100}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-gray-500">File Type</span>
            <select
              value={fileTypeFilter}
              onChange={(e) => setFileTypeFilter(e.target.value)}
              className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-white text-xs outline-none cursor-pointer"
            >
              <option value="">All</option>
              <option value="text">Text</option>
              <option value="pdf">PDF</option>
              <option value="image">Image</option>
              <option value="audio">Audio</option>
              <option value="video">Video</option>
              <option value="code">Code</option>
              <option value="html">HTML</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-gray-500">Min Score</span>
            <input
              type="number"
              value={threshold}
              onChange={(e) => setThreshold(Math.max(0, Math.min(1, Number(e.target.value))))}
              className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-white text-xs outline-none"
              min={0}
              max={1}
              step={0.05}
            />
          </label>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="rounded-lg border border-red-500/20 bg-red-500/5 px-3 py-2 text-xs text-red-400">
          {error}
        </div>
      )}

      {/* Response meta */}
      {response && (
        <div className="flex items-center gap-3 text-[10px] text-gray-500">
          <span className="flex items-center gap-1">
            <Zap size={10} /> {response.count} results
          </span>
          {response.execution_time_ms && (
            <span className="flex items-center gap-1">
              <Clock size={10} /> {response.execution_time_ms.toFixed(0)}ms
            </span>
          )}
          {response.reformulated_query && (
            <span className="text-purple-400 truncate flex-1" title={response.reformulated_query}>
              → {response.reformulated_query}
            </span>
          )}
        </div>
      )}

      {/* Results */}
      <div className="flex-1 overflow-y-auto space-y-2 scrollbar-thin">
        {loading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 size={20} className="animate-spin text-purple-400" />
          </div>
        )}

        {!loading && results.length === 0 && response && (
          <div className="text-center text-xs text-gray-500 py-8">No results found</div>
        )}

        {results.map((r, i) => {
          const Icon = FILE_ICONS[r.file_type] || FILE_ICONS.unknown;
          const sc = scoreStyle(r.score);
          const fileName = r.file_path?.split("/").pop() || "Unknown";

          return (
            <button
              key={`${r.qdrant_id}-${i}`}
              onClick={() => setViewingFile({ path: r.file_path, type: r.file_type })}
              className="w-full text-left rounded-xl border border-white/10 bg-white/[0.03] p-3 transition
                         hover:border-purple-500/30 hover:bg-white/[0.06] cursor-pointer group"
            >
              <div className="flex items-start gap-2.5">
                <Icon size={16} className="shrink-0 text-gray-400 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-white font-medium truncate group-hover:text-purple-300 transition">
                      {fileName}
                    </span>
                    <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-mono ${sc.bg} ${sc.text} border ${sc.border}`}>
                      {r.score.toFixed(3)}
                    </span>
                  </div>
                  <div className="text-[10px] text-gray-500 truncate mt-0.5">{r.file_path}</div>
                  {r.summary && (
                    <p className="text-xs text-gray-400 mt-1.5 leading-relaxed line-clamp-2">
                      {r.summary}
                    </p>
                  )}
                  {r.explanation && (
                    <p className="text-[11px] text-purple-300/80 mt-1 italic line-clamp-2">
                      {r.explanation}
                    </p>
                  )}
                </div>
                <Eye size={14} className="shrink-0 text-gray-600 group-hover:text-purple-400 transition mt-0.5" />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
