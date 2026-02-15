"use client";
// ============================================================
// InsightsPanel — Combined Weekly Digest + Knowledge Gaps
// ============================================================

import { useState, useEffect, useCallback } from "react";
import {
  CalendarDays,
  Lightbulb,
  Repeat,
  Brain,
  Bell,
  Sparkles,
  Star,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Target,
  CircleHelp,
  Flame,
  Archive,
  Layers,
} from "lucide-react";
import {
  fetchLatestDigest,
  generateDigest,
  fetchKnowledgeGaps,
  resolveKnowledgeGap,
  type WeeklyDigest,
  type KnowledgeGap,
} from "@/lib/api";

// ── Shared collapsible section ──

function Section({
  title,
  icon: Icon,
  items,
  color,
}: {
  title: string;
  icon: React.ElementType;
  items: string[];
  color: string;
}) {
  const [open, setOpen] = useState(true);
  if (items.length === 0) return null;

  return (
    <div className="mb-3">
      <button
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-semibold
                   uppercase tracking-wider transition hover:bg-white/5 cursor-pointer"
        style={{ color }}
      >
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <Icon size={14} />
        <span>
          {title} ({items.length})
        </span>
      </button>
      {open && (
        <ul className="ml-6 mt-1 space-y-1">
          {items.map((item, i) => (
            <li
              key={i}
              className="rounded-lg border border-white/5 bg-white/[0.02] px-3 py-2 text-xs
                         leading-relaxed text-gray-300"
            >
              {item}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ── Gap type badge colors & icons ──

const GAP_TYPE_META: Record<string, { icon: React.ElementType; color: string; label: string }> = {
  topic_sparsity: { icon: Target, color: "#4FC3F7", label: "Sparse Topic" },
  incomplete_plan: { icon: Layers, color: "#FF8A65", label: "Incomplete Plan" },
  unresolved_question: { icon: CircleHelp, color: "#FFD54F", label: "Unresolved Question" },
  decision_without_justification: { icon: AlertTriangle, color: "#EF5350", label: "Unjustified Decision" },
  abandoned_topic: { icon: Archive, color: "#CE93D8", label: "Abandoned Topic" },
};

// ── Subtab type ──

type SubTab = "digest" | "gaps";

export default function InsightsPanel() {
  const [subTab, setSubTab] = useState<SubTab>("digest");

  // Digest state
  const [digest, setDigest] = useState<WeeklyDigest | null>(null);
  const [digestLoading, setDigestLoading] = useState(true);
  const [digestGenerating, setDigestGenerating] = useState(false);
  const [digestError, setDigestError] = useState<string | null>(null);

  // Knowledge gaps state
  const [gaps, setGaps] = useState<KnowledgeGap[]>([]);
  const [gapsLoading, setGapsLoading] = useState(true);
  const [gapsError, setGapsError] = useState<string | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  // Load digest
  const loadDigest = useCallback(async () => {
    setDigestLoading(true);
    setDigestError(null);
    try {
      const d = await fetchLatestDigest();
      setDigest(d);
    } catch {
      setDigestError("Failed to load digest");
    } finally {
      setDigestLoading(false);
    }
  }, []);

  // Load knowledge gaps
  const loadGaps = useCallback(async () => {
    setGapsLoading(true);
    setGapsError(null);
    try {
      const g = await fetchKnowledgeGaps();
      setGaps(g);
    } catch {
      setGapsError("Could not load knowledge gaps");
    } finally {
      setGapsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDigest();
    loadGaps();
  }, [loadDigest, loadGaps]);

  const handleGenerateDigest = async () => {
    setDigestGenerating(true);
    setDigestError(null);
    try {
      const d = await generateDigest();
      setDigest(d);
    } catch {
      setDigestError("Failed to generate digest");
    } finally {
      setDigestGenerating(false);
    }
  };

  const handleResolveGap = async (gapId: string) => {
    setResolvingId(gapId);
    try {
      await resolveKnowledgeGap(gapId);
      setGaps((prev) => prev.filter((g) => g.id !== gapId));
    } catch {
      // silent
    } finally {
      setResolvingId(null);
    }
  };

  // Severity bar color
  const severityColor = (score: number) => {
    if (score >= 0.8) return "bg-red-500";
    if (score >= 0.5) return "bg-amber-500";
    return "bg-emerald-500";
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Lightbulb size={18} className="text-[#76b900]" />
          <h2 className="text-base font-semibold text-white">Insights</h2>
        </div>
      </div>

      {/* Sub-tab switcher */}
      <div className="flex rounded-lg border border-white/10 overflow-hidden text-xs">
        <button
          onClick={() => setSubTab("digest")}
          className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 transition cursor-pointer
            ${subTab === "digest"
              ? "bg-[#76b900]/15 text-[#76b900] border-r border-white/10"
              : "text-gray-400 hover:bg-white/5 border-r border-white/10"}`}
        >
          <FileText size={13} />
          Weekly Digest
        </button>
        <button
          onClick={() => setSubTab("gaps")}
          className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 transition cursor-pointer
            ${subTab === "gaps"
              ? "bg-purple-500/15 text-purple-400"
              : "text-gray-400 hover:bg-white/5"}`}
        >
          <AlertTriangle size={13} />
          Gaps
          {gaps.length > 0 && (
            <span className="ml-1 rounded-full bg-purple-500/20 border border-purple-400/30 px-1.5 py-0.5 text-[10px] text-purple-300">
              {gaps.length}
            </span>
          )}
        </button>
      </div>

      {/* ══════════ DIGEST TAB ══════════ */}
      {subTab === "digest" && (
        <div className="space-y-3">
          {/* Generate button */}
          <div className="flex justify-end">
            <button
              onClick={handleGenerateDigest}
              disabled={digestGenerating}
              className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5
                         px-3 py-1.5 text-xs font-medium text-gray-300 transition
                         hover:border-[#76b900]/30 hover:bg-[#76b900]/10 hover:text-white
                         disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw size={12} className={digestGenerating ? "animate-spin" : ""} />
              {digestGenerating ? "Generating…" : "Generate"}
            </button>
          </div>

          {/* Error */}
          {digestError && (
            <div className="rounded-lg border border-red-500/20 bg-red-500/5 px-3 py-2 text-xs text-red-400">
              {digestError}
            </div>
          )}

          {/* Loading */}
          {digestLoading && !digest && (
            <div className="flex items-center justify-center py-12 text-sm text-gray-500">
              <RefreshCw size={16} className="mr-2 animate-spin" />
              Loading digest…
            </div>
          )}

          {/* Empty state */}
          {!digestLoading && !digest && !digestError && (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <CalendarDays size={32} className="text-gray-600" />
              <p className="text-sm text-gray-500">No digest available yet.</p>
              <p className="text-xs text-gray-600">
                Click &quot;Generate&quot; to create a weekly summary from your memories.
              </p>
            </div>
          )}

          {/* Digest content */}
          {digest && (
            <>
              <div className="flex items-center gap-2">
                <CalendarDays size={14} className="text-gray-500" />
                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-0.5 text-xs font-mono text-gray-400">
                  {digest.week_range}
                </span>
              </div>

              <div className="rounded-xl border border-[#76b900]/20 bg-[#76b900]/5 px-4 py-3">
                <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#76b900]">
                  <Lightbulb size={12} />
                  Executive Summary
                </div>
                <p className="text-sm leading-relaxed text-gray-200">
                  {digest.executive_summary}
                </p>
              </div>

              <Section title="Recurring Topics" icon={Repeat} items={digest.recurring_topics} color="#4FC3F7" />
              <Section title="Forgotten Intentions" icon={Brain} items={digest.forgotten_intentions} color="#FF8A65" />
              <Section title="Reminders" icon={Bell} items={digest.reminders} color="#FFD54F" />
              <Section title="Interests" icon={Sparkles} items={digest.interests} color="#81C784" />
              <Section title="Highlights" icon={Star} items={digest.highlights} color="#BA68C8" />
            </>
          )}
        </div>
      )}

      {/* ══════════ KNOWLEDGE GAPS TAB ══════════ */}
      {subTab === "gaps" && (
        <div className="space-y-3">
          {/* Refresh */}
          <div className="flex items-center justify-between">
            <p className="text-xs text-gray-500">
              Knowledge areas that need attention
            </p>
            <button
              onClick={loadGaps}
              disabled={gapsLoading}
              className="rounded-lg p-1.5 text-gray-400 transition hover:bg-white/10 hover:text-white disabled:opacity-40 cursor-pointer"
              aria-label="Refresh gaps"
            >
              <RefreshCw size={14} className={gapsLoading ? "animate-spin" : ""} />
            </button>
          </div>

          {/* Error */}
          {gapsError && (
            <div className="rounded-lg border border-red-500/20 bg-red-500/5 px-3 py-2 text-xs text-red-400">
              {gapsError}
            </div>
          )}

          {/* Loading */}
          {gapsLoading && gaps.length === 0 && !gapsError && (
            <div className="flex items-center justify-center py-12 text-sm text-gray-500">
              <RefreshCw size={16} className="mr-2 animate-spin" />
              Loading knowledge gaps…
            </div>
          )}

          {/* Empty */}
          {!gapsLoading && gaps.length === 0 && !gapsError && (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <CheckCircle2 size={32} className="text-emerald-600" />
              <p className="text-sm text-gray-500">No knowledge gaps detected.</p>
              <p className="text-xs text-gray-600">
                Your knowledge base looks well-rounded!
              </p>
            </div>
          )}

          {/* Gap list */}
          {gaps.length > 0 && (
            <div className="flex flex-col gap-2">
              {gaps.map((gap) => {
                const meta = GAP_TYPE_META[gap.gap_type] || {
                  icon: AlertTriangle,
                  color: "#a1a1a1",
                  label: gap.gap_type,
                };
                const GapIcon = meta.icon;

                return (
                  <div
                    key={gap.id}
                    className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 flex flex-col gap-2"
                  >
                    {/* Top row */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <GapIcon size={14} style={{ color: meta.color }} className="shrink-0" />
                        <span className="text-sm font-medium text-white truncate">
                          {gap.topic_name}
                        </span>
                      </div>
                      <span
                        className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium border"
                        style={{
                          color: meta.color,
                          borderColor: `${meta.color}40`,
                          backgroundColor: `${meta.color}12`,
                        }}
                      >
                        {meta.label}
                      </span>
                    </div>

                    {/* Description */}
                    <p className="text-xs text-gray-400 leading-relaxed">
                      {gap.description}
                    </p>

                    {/* Severity bar */}
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-gray-500 w-12">Severity</span>
                      <div className="flex-1 h-1.5 rounded-full bg-white/5 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${severityColor(gap.severity_score)}`}
                          style={{ width: `${Math.min(100, gap.severity_score * 100)}%` }}
                        />
                      </div>
                      <span className="text-[10px] text-gray-500 w-8 text-right">
                        {(gap.severity_score * 100).toFixed(0)}%
                      </span>
                    </div>

                    {/* Resolve action */}
                    <div className="flex justify-end pt-1">
                      <button
                        onClick={() => handleResolveGap(gap.id)}
                        disabled={resolvingId === gap.id}
                        className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5
                                   px-2.5 py-1 text-[10px] text-gray-400 transition
                                   hover:border-emerald-400/30 hover:bg-emerald-500/10 hover:text-emerald-300
                                   disabled:opacity-40 cursor-pointer"
                      >
                        <CheckCircle2 size={11} />
                        {resolvingId === gap.id ? "Resolving…" : "Mark Resolved"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
