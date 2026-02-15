"use client";
// ============================================================
// OrganisePanel — File organisation powered by Organisation Service
// ============================================================

import { useState, useCallback, useEffect, useMemo } from "react";
import {
  FolderTree,
  Loader2,
  Play,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  FolderOpen,
  FileText,
  RefreshCw,
  Eye,
  Undo2,
} from "lucide-react";
import { organiseFiles, confirmOrganise, orgServiceStatus } from "@/lib/api";
import type { OrganiseDryRunResult, OrganiseAppliedResult, OrganiseResult } from "@/lib/types";
import { useBackendStore, useUISettingsStore } from "@/lib/store";

type Phase = "input" | "preview" | "applying" | "done";

/** Flatten proposed_structure into a list of move actions for display */
function flattenProposed(proposed: Record<string, string[]>) {
  const items: { folder: string; file: string }[] = [];
  for (const [folder, files] of Object.entries(proposed)) {
    for (const file of files) {
      items.push({ folder, file });
    }
  }
  return items;
}

export default function OrganisePanel() {
  const [query, setQuery] = useState("");
  const [rootDir, setRootDir] = useState("");
  const [phase, setPhase] = useState<Phase>("input");
  const [dryRunResult, setDryRunResult] = useState<OrganiseDryRunResult | null>(null);
  const [appliedResult, setAppliedResult] = useState<OrganiseAppliedResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serviceOnline, setServiceOnline] = useState<boolean | null>(null);
  const [humanApproved, setHumanApproved] = useState(false);
  const [approvalPhrase, setApprovalPhrase] = useState("");

  const watchedDirs = useBackendStore((s) => s.watchedDirs);
  const humanInLoopEnabled = useUISettingsStore((s) => s.humanInLoopEnabled);

  // Check service status
  useEffect(() => {
    orgServiceStatus()
      .then(() => setServiceOnline(true))
      .catch(() => setServiceOnline(false));
  }, []);

  // Auto-fill root dir from watched dirs
  useEffect(() => {
    if (!rootDir && watchedDirs.length > 0) {
      setRootDir(watchedDirs[0]);
    }
  }, [rootDir, watchedDirs]);

  const proposedActions = useMemo(
    () => (dryRunResult ? flattenProposed(dryRunResult.proposed_structure) : []),
    [dryRunResult]
  );

  const handlePreview = useCallback(async () => {
    if (!query.trim() || !rootDir.trim()) return;
    setLoading(true);
    setError(null);

    try {
      const result: OrganiseResult = await organiseFiles(query, rootDir, true);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      if (result.status === "dry_run") {
        setDryRunResult(result as OrganiseDryRunResult);
        setPhase("preview");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to generate plan");
    } finally {
      setLoading(false);
    }
  }, [query, rootDir]);

  const handleConfirm = useCallback(async () => {
    if (!query.trim() || !rootDir.trim()) return;
    if (humanInLoopEnabled) {
      const hasPhrase = approvalPhrase.trim().toUpperCase() === "APPROVE";
      if (!humanApproved || !hasPhrase) {
        setError('Human approval required: check confirmation and type "APPROVE".');
        return;
      }
    }

    setPhase("applying");
    setLoading(true);
    setError(null);

    try {
      const result: OrganiseResult = await confirmOrganise(query, rootDir);
      if ("error" in result) {
        setError(result.error);
        setPhase("preview");
        return;
      }
      if (result.status === "applied") {
        setAppliedResult(result as OrganiseAppliedResult);
        setPhase("done");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to apply changes");
      setPhase("preview");
    } finally {
      setLoading(false);
    }
  }, [approvalPhrase, humanApproved, humanInLoopEnabled, query, rootDir]);

  const handleReset = useCallback(() => {
    setPhase("input");
    setDryRunResult(null);
    setAppliedResult(null);
    setError(null);
    setHumanApproved(false);
    setApprovalPhrase("");
  }, []);

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-lg font-bold text-white">
          <FolderTree size={20} className="text-purple-400" />
          Organise Files
        </h2>
        <div className="flex items-center gap-2">
          {serviceOnline !== null && (
            <span className={`flex items-center gap-1 text-[10px] ${serviceOnline ? "text-green-400" : "text-red-400"}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${serviceOnline ? "bg-green-400" : "bg-red-400"}`} />
              {serviceOnline ? "Online" : "Offline"}
            </span>
          )}
          {phase !== "input" && (
            <button
              onClick={handleReset}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-gray-400
                         hover:bg-white/10 hover:text-white transition cursor-pointer"
            >
              <Undo2 size={12} /> Reset
            </button>
          )}
        </div>
      </div>

      {/* Input Phase */}
      {phase === "input" && (
        <>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-[11px] text-gray-400">
            Describe how you want your files organised. A dry-run preview will be shown before any changes are applied.
          </div>

          {/* Root directory */}
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-gray-500">Root Directory</span>
            <div className="flex gap-2">
              <input
                type="text"
                value={rootDir}
                onChange={(e) => setRootDir(e.target.value)}
                placeholder="/path/to/your/files"
                className="flex-1 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white
                           placeholder-gray-500 outline-none focus:border-purple-500/50"
              />
              {watchedDirs.length > 1 && (
                <select
                  value={rootDir}
                  onChange={(e) => setRootDir(e.target.value)}
                  className="rounded-lg border border-white/10 bg-white/[0.04] px-2 text-xs text-white outline-none cursor-pointer"
                >
                  {watchedDirs.map((d) => (
                    <option key={d} value={d}>{d.split("/").pop()}</option>
                  ))}
                </select>
              )}
            </div>
          </label>

          {/* Query */}
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-gray-500">Organisation Instruction</span>
            <textarea
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. Group all PDFs into a Research folder, move images to Media..."
              rows={3}
              className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white
                         placeholder-gray-500 outline-none focus:border-purple-500/50 resize-none"
            />
          </label>

          <button
            onClick={handlePreview}
            disabled={loading || !query.trim() || !rootDir.trim()}
            className="flex items-center justify-center gap-2 rounded-xl bg-purple-500/20 border border-purple-500/40
                       px-4 py-2.5 text-sm font-medium text-purple-300 transition
                       hover:bg-purple-500/30 disabled:opacity-30 cursor-pointer"
          >
            {loading ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Eye size={16} />
            )}
            Preview Plan (Dry Run)
          </button>
        </>
      )}

      {/* Error */}
      {error && (
        <div className="rounded-lg border border-red-500/20 bg-red-500/5 px-3 py-2 text-xs text-red-400 flex items-center gap-2">
          <AlertCircle size={14} />
          {error}
        </div>
      )}

      {/* Preview Phase (dry run results) */}
      {phase === "preview" && dryRunResult && (
        <>
          {/* Explanation */}
          <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3">
            <div className="text-[10px] text-gray-500 mb-1 uppercase tracking-wider">Plan Summary</div>
            <p className="text-xs text-gray-300 leading-relaxed">{dryRunResult.explanation}</p>
            <div className="flex gap-4 mt-2 text-[10px] text-gray-500">
              <span>{dryRunResult.total_folders} folders</span>
              <span>{dryRunResult.total_files} files</span>
              {dryRunResult.interpreted_criteria && (
                <span>Criteria: {dryRunResult.interpreted_criteria}</span>
              )}
            </div>
          </div>

          <div className="text-[10px] text-gray-500 uppercase tracking-wider">
            Proposed Moves ({proposedActions.length})
          </div>

          <div className="flex-1 overflow-y-auto space-y-1.5 scrollbar-thin">
            {Object.entries(dryRunResult.proposed_structure).map(([folder, files]) => (
              <div key={folder} className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2">
                <div className="flex items-center gap-2 mb-1.5">
                  <FolderOpen size={14} className="text-purple-400" />
                  <span className="text-xs font-medium text-purple-300">{folder}/</span>
                  <span className="ml-auto text-[10px] text-gray-500">{files.length} files</span>
                </div>
                <div className="space-y-0.5 ml-5">
                  {files.map((file) => (
                    <div key={file} className="flex items-center gap-1.5 text-[10px] text-gray-400 font-mono">
                      <FileText size={10} className="text-gray-500 shrink-0" />
                      <span className="truncate">{file}</span>
                      <ArrowRight size={8} className="text-gray-600 shrink-0" />
                      <span className="text-purple-400/70 truncate">{folder}/{file}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}

            {proposedActions.length === 0 && (
              <div className="text-center text-xs text-gray-500 py-8">
                No actions generated. Try a different instruction.
              </div>
            )}
          </div>

          {humanInLoopEnabled && proposedActions.length > 0 && (
            <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-3">
              <div className="text-[11px] font-semibold text-amber-300 uppercase tracking-wider">
                Human-in-the-loop approval
              </div>
              <p className="mt-1 text-xs text-amber-100/90">
                Review the plan, then confirm before files are moved.
              </p>

              <label className="mt-2 flex items-center gap-2 text-xs text-amber-100/90">
                <input
                  type="checkbox"
                  checked={humanApproved}
                  onChange={(e) => setHumanApproved(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-amber-400/40 bg-transparent accent-amber-400"
                />
                I reviewed the proposed moves.
              </label>

              <label className="mt-2 flex flex-col gap-1">
                <span className="text-[11px] text-amber-200/80">Type APPROVE to continue</span>
                <input
                  value={approvalPhrase}
                  onChange={(e) => setApprovalPhrase(e.target.value)}
                  placeholder="APPROVE"
                  className="rounded-lg border border-amber-400/30 bg-black/20 px-2.5 py-1.5 text-xs text-amber-100
                             placeholder-amber-200/40 outline-none focus:border-amber-300"
                />
              </label>
            </div>
          )}

          {/* Confirm button */}
          {proposedActions.length > 0 && (
            <button
              onClick={handleConfirm}
              disabled={
                loading ||
                (humanInLoopEnabled && (!humanApproved || approvalPhrase.trim().toUpperCase() !== "APPROVE"))
              }
              className="flex items-center justify-center gap-2 rounded-xl bg-green-500/15 border border-green-500/40
                         px-4 py-2.5 text-sm font-medium text-green-300 transition
                         hover:bg-green-500/25 disabled:opacity-30 cursor-pointer"
            >
              {loading ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Play size={16} />
              )}
              Apply Changes ({proposedActions.length} moves)
            </button>
          )}
        </>
      )}

      {/* Done Phase (applied results) */}
      {phase === "done" && appliedResult && (
        <>
          <div className="flex items-center justify-center gap-2 rounded-xl bg-green-500/10 border border-green-500/30
                          px-4 py-2 text-sm text-green-400">
            <CheckCircle2 size={16} />
            {appliedResult.files_moved} files moved into {appliedResult.folders_created.length} folders
          </div>

          <div className="text-[10px] text-gray-500 uppercase tracking-wider">
            Applied Changes ({appliedResult.details.length})
          </div>

          <div className="flex-1 overflow-y-auto space-y-1.5 scrollbar-thin">
            {appliedResult.details.map((d, i) => (
              <div key={i} className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs">
                <div className="flex items-center gap-2 mb-1">
                  <CheckCircle2 size={12} className="text-green-400 shrink-0" />
                  <span className="text-gray-400 font-mono text-[10px] truncate">{d.old_path}</span>
                </div>
                <div className="flex items-center gap-1 text-gray-500 font-mono text-[10px] ml-5">
                  <ArrowRight size={10} />
                  <span className="truncate text-purple-300">{d.new_path}</span>
                </div>
                {d.explanation && (
                  <div className="text-[10px] text-gray-500 mt-1 ml-5 italic">{d.explanation}</div>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {/* Applying Phase */}
      {phase === "applying" && (
        <div className="flex-1 flex items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <Loader2 size={28} className="animate-spin text-purple-400" />
            <span className="text-sm text-gray-400">Applying changes…</span>
          </div>
        </div>
      )}
    </div>
  );
}
