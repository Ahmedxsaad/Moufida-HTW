"use client";
// ============================================================
// SettingsPanel — polished settings with backend status
// ============================================================

import React, { useCallback, useEffect, useState } from "react";
import {
  Settings,
  Monitor,
  FolderOpen,
  RotateCcw,
  Zap,
  RefreshCw,
  Loader2,
  X,
  Wifi,
  WifiOff,
  Database,
  Server,
} from "lucide-react";
import { useBackendStore, useUISettingsStore } from "@/lib/store";
import { fetchStatus, fetchWatchedDirs, removeWatchedDir } from "@/lib/api";
import { updateOverlayShortcuts } from "@/lib/tauri";

/* ---------- Reusable controls ---------- */

function ToggleControl({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between">
      <span className="text-xs text-gray-400">{label}</span>
      <button
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 rounded-full transition-colors duration-200 cursor-pointer
          ${checked ? "bg-purple-500" : "bg-white/10"}`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform duration-200
            ${checked ? "translate-x-4" : ""}`}
        />
      </button>
    </label>
  );
}

function SliderControl({
  label,
  value,
  min,
  max,
  step = 1,
  unit = "",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-4">
      <span className="text-xs text-gray-400">{label}</span>
      <div className="flex items-center gap-2">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="h-1 w-24 cursor-pointer appearance-none rounded-full bg-white/10
                     accent-purple-500"
        />
        <span className="w-12 text-right font-mono text-xs text-gray-300">
          {value}
          {unit}
        </span>
      </div>
    </label>
  );
}

function SectionHeader({ icon: Icon, title }: { icon: React.ElementType; title: string }) {
  return (
    <div className="flex items-center gap-2 border-b border-white/5 pb-2 pt-4 first:pt-0">
      <Icon size={14} className="text-purple-400" />
      <span className="text-xs font-semibold uppercase tracking-wider text-gray-300">{title}</span>
    </div>
  );
}

/* ---------- Main component ---------- */

export default function SettingsPanel() {
  const { connected, pointCount, watchedDirs, setWatchedDirs, setPointCount, setConnected } = useBackendStore();
  const {
    overlayOpacity,
    animSpeed,
    enableBlur,
    enableAnimations,
    humanInLoopEnabled,
    overlayHotkeys,
    llmBaseUrl,
    llmModel,
    setOverlayOpacity,
    setAnimSpeed,
    setEnableBlur,
    setEnableAnimations,
    setHumanInLoopEnabled,
    setOverlayHotkeys,
    setLlmBaseUrl,
    setLlmModel,
    resetSettings,
  } = useUISettingsStore();
  const [apiEndpoint] = useState("http://127.0.0.1:8100/api");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [hotkeysInput, setHotkeysInput] = useState(overlayHotkeys);
  const [hotkeyStatus, setHotkeyStatus] = useState<string>("");

  const refreshStatus = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const status = await fetchStatus();
      setConnected(true);
      setPointCount(status.points_in_qdrant);
      setWatchedDirs(status.watched_directories || []);
    } catch {
      setConnected(false);
    } finally {
      setIsRefreshing(false);
    }
  }, [setConnected, setPointCount, setWatchedDirs]);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    setHotkeysInput(overlayHotkeys);
  }, [overlayHotkeys]);

  const handleRemoveDir = async (dir: string) => {
    try {
      await removeWatchedDir(dir);
      const dirs = await fetchWatchedDirs();
      setWatchedDirs(dirs);
    } catch (err) {
      console.error("Failed to remove dir:", err);
    }
  };

  const applyHotkeys = async () => {
    const requested = hotkeysInput
      .split(",")
      .map((key) => key.trim())
      .filter(Boolean);

    if (requested.length === 0) {
      setHotkeyStatus("Enter at least one shortcut.");
      return;
    }

    const registered = await updateOverlayShortcuts(requested);
    if (registered.length > 0) {
      const joined = registered.join(", ");
      setOverlayHotkeys(joined);
      setHotkeysInput(joined);
      setHotkeyStatus(`Active: ${joined}`);
    } else {
      setHotkeyStatus("Could not register those shortcuts in this runtime.");
    }
  };

  return (
    <div className="flex h-full flex-col gap-1 overflow-y-auto pr-1 scrollbar-thin">
      <h2 className="flex items-center gap-2 text-lg font-bold text-white">
        <Settings size={20} className="text-purple-400" />
        Settings
      </h2>

      {/* ── Backend Status ── */}
      <SectionHeader icon={Server} title="Backend Status" />
      <div className="flex flex-col gap-3 py-2">
        <div className="flex items-center justify-between">
          <span className="text-xs text-gray-400">Connection</span>
          <div className="flex items-center gap-2">
            {connected ? (
              <Wifi size={12} className="text-purple-400" />
            ) : (
              <WifiOff size={12} className="text-red-400" />
            )}
            <span className={`text-xs font-medium ${connected ? "text-purple-400" : "text-red-400"}`}>
              {connected ? "Connected" : "Offline"}
            </span>
          </div>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-xs text-gray-400">API Endpoint</span>
          <span className="text-xs text-gray-300 font-mono">{apiEndpoint}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-xs text-gray-400">WebSocket</span>
          <span className="text-xs text-gray-300 font-mono">ws://…:8100/events</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-xs text-gray-400">Points in Qdrant</span>
          <div className="flex items-center gap-1.5">
            <Database size={11} className="text-purple-400" />
            <span className="text-xs text-purple-400 font-mono">{pointCount ?? "—"}</span>
          </div>
        </div>
        <button
          onClick={refreshStatus}
          disabled={isRefreshing}
          className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5
                     px-4 py-2 text-xs font-medium text-gray-300 transition
                     hover:border-purple-400/50 hover:text-purple-300 disabled:opacity-30 cursor-pointer"
        >
          {isRefreshing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          {isRefreshing ? "Refreshing…" : "Refresh Status"}
        </button>
      </div>

      {/* ── Watched Directories ── */}
      <SectionHeader icon={FolderOpen} title="Watched Directories" />
      <div className="flex flex-col gap-2 py-2">
        {watchedDirs.length === 0 ? (
          <p className="text-xs text-gray-500">No directories being watched. Add one from the Files panel.</p>
        ) : (
          watchedDirs.map((dir) => (
            <div key={dir} className="flex items-center justify-between rounded-lg border border-white/10 bg-white/5 px-3 py-2">
              <span className="text-xs text-gray-300 font-mono truncate flex-1">{dir}</span>
              <button
                onClick={() => handleRemoveDir(dir)}
                className="ml-2 rounded-md p-1 text-gray-500 hover:bg-white/10 hover:text-red-400 transition cursor-pointer"
                aria-label={`Remove ${dir}`}
              >
                <X size={12} />
              </button>
            </div>
          ))
        )}
      </div>

      {/* ── Display ── */}
      <SectionHeader icon={Monitor} title="Display" />
      <div className="flex flex-col gap-3 py-2">
        <SliderControl
          label="Overlay Opacity"
          value={overlayOpacity}
          min={10}
          max={100}
          unit="%"
          onChange={setOverlayOpacity}
        />
        <SliderControl
          label="Animation Speed"
          value={animSpeed}
          min={0}
          max={500}
          step={50}
          unit="ms"
          onChange={setAnimSpeed}
        />
        <ToggleControl label="Enable Blur Effects" checked={enableBlur} onChange={setEnableBlur} />
        <ToggleControl label="Enable Animations" checked={enableAnimations} onChange={setEnableAnimations} />
      </div>

      {/* ── Hosted LLM ── */}
      <SectionHeader icon={Zap} title="Hosted LLM" />
      <div className="flex flex-col gap-3 py-2">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-gray-400">Base URL</span>
          <input
            value={llmBaseUrl}
            onChange={(e) => setLlmBaseUrl(e.target.value)}
            placeholder="https://your-llm-endpoint.ngrok-free.app"
            className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-gray-200
                       placeholder-gray-500 outline-none transition focus:border-purple-400/50"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-xs text-gray-400">Model</span>
          <input
            value={llmModel}
            onChange={(e) => setLlmModel(e.target.value)}
            placeholder="qwen3:4b-thinking-2507-q4_K_M"
            className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-gray-200
                       placeholder-gray-500 outline-none transition focus:border-purple-400/50"
          />
        </label>
      </div>

      {/* ── Advanced ── */}
      <SectionHeader icon={Zap} title="Advanced" />
      <div className="flex flex-col gap-3 py-2 pb-4">
        <ToggleControl
          label="Require approval before Copilot sends prompts"
          checked={humanInLoopEnabled}
          onChange={setHumanInLoopEnabled}
        />
        <button
          onClick={resetSettings}
          className="flex items-center justify-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10
                     px-4 py-2.5 text-xs font-medium text-red-400 transition
                     hover:border-red-500/50 hover:bg-red-500/20 cursor-pointer"
        >
          <RotateCcw size={14} />
          Reset All Settings
        </button>
      </div>

      {/* Keyboard shortcuts reference */}
      <SectionHeader icon={Zap} title="Keyboard Shortcuts" />
      <div className="flex flex-col gap-2 py-2 pb-4 text-xs text-gray-400">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-gray-400">Overlay Toggle Hotkeys (comma-separated)</span>
          <input
            value={hotkeysInput}
            onChange={(e) => {
              setHotkeysInput(e.target.value);
              setHotkeyStatus("");
            }}
            placeholder="Ctrl+Space, Ctrl+Shift+Space, F8"
            className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-gray-200
                       placeholder-gray-500 outline-none transition focus:border-purple-400/50"
          />
        </label>
        <button
          onClick={applyHotkeys}
          className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5
                     px-4 py-2 text-xs font-medium text-gray-300 transition
                     hover:border-purple-400/50 hover:text-purple-300 cursor-pointer"
        >
          Apply Overlay Hotkeys
        </button>
        {hotkeyStatus && <p className="text-[11px] text-purple-300">{hotkeyStatus}</p>}
        {[
          ["Escape", "Close panel / Hide overlay"],
          ["Dock buttons", "Toggle panels"],
        ].map(([key, desc]) => (
          <div key={key} className="flex items-center justify-between">
            <span>{desc}</span>
            <kbd className="rounded bg-white/10 px-2 py-0.5 font-mono text-[10px] text-gray-300">{key}</kbd>
          </div>
        ))}
      </div>

      {/* ── About ── */}
      <div className="border-t border-white/5 pt-4 text-center">
        <div className="text-[10px] text-gray-600">
          COPP v0.1.0 — Local-first AI File Explorer
        </div>
        <div className="text-[10px] text-gray-700 mt-1">
          Powered by Qdrant + MongoDB + CLIP embeddings
        </div>
      </div>
    </div>
  );
}
