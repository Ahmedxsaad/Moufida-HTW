"use client";
// ============================================================
// BottomHUD — NVIDIA-styled status bar
// ============================================================

import { Database, FileText, Cpu, Wifi, WifiOff, Gauge } from "lucide-react";
import { useBackendStore } from "@/lib/store";

export default function BottomHUD() {
  const { connected, indexProgress, agents, pointCount, files } = useBackendStore();

  const activeCount = agents.filter(
    (a) => a.state === "running" || a.state === "indexing" || a.state === "thinking",
  ).length;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-[9998] pointer-events-none">
      <div className="flex items-center justify-center pb-2">
        <div className="pointer-events-auto luxury-panel flex items-center gap-4 rounded-2xl
                        px-4 py-2 text-[10px] font-medium
                        shadow-[0_12px_38px_rgba(0,0,0,0.45)]">
          {/* Connection status */}
          <div className="flex items-center gap-1.5">
            {connected ? (
              <Wifi size={10} className="text-purple-400" />
            ) : (
              <WifiOff size={10} className="text-red-400" />
            )}
            <span className={connected ? "text-purple-300" : "text-red-400"}>
              {connected ? "CONNECTED" : "OFFLINE"}
            </span>
          </div>

          {/* Divider */}
          <div className="w-px h-3 bg-white/10" />

          {/* Points indexed */}
          <div className="flex items-center gap-1.5">
            <Database size={10} className="text-gray-500" />
            <span className="text-gray-400">INDEX</span>
            <span className="text-cyan-300 font-mono">{pointCount ?? 0}</span>
          </div>

          {/* Divider */}
          <div className="w-px h-3 bg-white/10" />

          {/* Ingestion progress */}
          <div className="flex items-center gap-1.5">
            <Gauge size={10} className="text-gray-500" />
            <span className="text-gray-400">INGEST</span>
            <div className="w-16 h-1 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-purple-500 transition-all duration-500"
                style={{ width: `${indexProgress}%` }}
              />
            </div>
            <span className="text-purple-300 font-mono">{indexProgress}%</span>
          </div>

          {/* Divider */}
          <div className="w-px h-3 bg-white/10" />

          {/* Files */}
          <div className="flex items-center gap-1.5">
            <FileText size={10} className="text-gray-500" />
            <span className="text-gray-400">FILES</span>
            <span className="text-white font-mono">{files.length}</span>
          </div>

          {/* Divider */}
          <div className="w-px h-3 bg-white/10" />

          {/* Active agents */}
          <div className="flex items-center gap-1.5">
            <Cpu size={10} className="text-gray-500" />
            <span className="text-gray-400">AGENTS</span>
            <span className={activeCount > 0 ? "text-purple-400 font-mono" : "text-gray-500 font-mono"}>
              {activeCount}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
