"use client";
// ============================================================
// DigestPanel — Weekly Memory Digest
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
} from "lucide-react";
import { fetchLatestDigest, generateDigest, type WeeklyDigest } from "@/lib/api";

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

export default function DigestPanel() {
  const [digest, setDigest] = useState<WeeklyDigest | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await fetchLatestDigest();
      setDigest(d);
    } catch (e) {
      setError("Failed to load digest");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    try {
      const d = await generateDigest();
      setDigest(d);
    } catch (e) {
      setError("Failed to generate digest");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <FileText size={18} className="text-[#76b900]" />
          <h2 className="text-base font-semibold text-white">Weekly Digest</h2>
        </div>
        <button
          onClick={handleGenerate}
          disabled={generating}
          className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5
                     px-3 py-1.5 text-xs font-medium text-gray-300 transition
                     hover:border-[#76b900]/30 hover:bg-[#76b900]/10 hover:text-white
                     disabled:opacity-40 cursor-pointer"
        >
          <RefreshCw size={12} className={generating ? "animate-spin" : ""} />
          {generating ? "Generating…" : "Generate"}
        </button>
      </div>

      {/* Error */}
      {error && (
        <div className="rounded-lg border border-red-500/20 bg-red-500/5 px-3 py-2 text-xs text-red-400">
          {error}
        </div>
      )}

      {/* Loading */}
      {loading && !digest && (
        <div className="flex items-center justify-center py-12 text-sm text-gray-500">
          <RefreshCw size={16} className="mr-2 animate-spin" />
          Loading digest…
        </div>
      )}

      {/* Empty state */}
      {!loading && !digest && !error && (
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
          {/* Week range badge */}
          <div className="flex items-center gap-2">
            <CalendarDays size={14} className="text-gray-500" />
            <span className="rounded-full border border-white/10 bg-white/5 px-3 py-0.5 text-xs font-mono text-gray-400">
              {digest.week_range}
            </span>
          </div>

          {/* Executive summary */}
          <div className="rounded-xl border border-[#76b900]/20 bg-[#76b900]/5 px-4 py-3">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#76b900]">
              <Lightbulb size={12} />
              Executive Summary
            </div>
            <p className="text-sm leading-relaxed text-gray-200">
              {digest.executive_summary}
            </p>
          </div>

          {/* Sections */}
          <Section
            title="Recurring Topics"
            icon={Repeat}
            items={digest.recurring_topics}
            color="#4FC3F7"
          />
          <Section
            title="Forgotten Intentions"
            icon={Brain}
            items={digest.forgotten_intentions}
            color="#FF8A65"
          />
          <Section
            title="Reminders"
            icon={Bell}
            items={digest.reminders}
            color="#FFD54F"
          />
          <Section
            title="Interests"
            icon={Sparkles}
            items={digest.interests}
            color="#81C784"
          />
          <Section
            title="Highlights"
            icon={Star}
            items={digest.highlights}
            color="#BA68C8"
          />
        </>
      )}
    </div>
  );
}
