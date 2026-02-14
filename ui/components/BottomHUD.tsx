"use client";

import { useBackendStore } from "@/lib/store";

export default function BottomHUD() {
  const { connected, indexProgress, agents } = useBackendStore();

  const activeCount = agents.filter(
    (a) => a.state === "running" || a.state === "indexing" || a.state === "thinking"
  ).length;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-[9998] pointer-events-none">
      <div className="flex items-center justify-center pb-2">
        <div className="glass-panel pointer-events-auto flex items-center gap-4 px-4 py-1.5 text-[10px] font-medium">
          {/* Connection status */}
          <div className="flex items-center gap-1.5">
            <div
              className={`w-1.5 h-1.5 rounded-full ${
                connected ? "bg-cyber-green pulse-glow" : "bg-cyber-orange"
              }`}
            />
            <span className={connected ? "text-cyber-green" : "text-cyber-orange"}>
              {connected ? "CONNECTED" : "OFFLINE"}
            </span>
          </div>

          {/* Divider */}
          <div className="w-px h-3 bg-cyber-border" />

          {/* Ingestion progress */}
          <div className="flex items-center gap-1.5">
            <span className="text-cyber-dim">INGEST</span>
            <div className="w-16 h-1 rounded-full bg-cyber-surface overflow-hidden">
              <div
                className="h-full rounded-full bg-cyber-cyan transition-all duration-500"
                style={{ width: `${indexProgress}%` }}
              />
            </div>
            <span className="text-cyber-cyan">{indexProgress}%</span>
          </div>

          {/* Divider */}
          <div className="w-px h-3 bg-cyber-border" />

          {/* Active agents */}
          <div className="flex items-center gap-1.5">
            <span className="text-cyber-dim">AGENTS</span>
            <span className={activeCount > 0 ? "text-cyber-green" : "text-cyber-dim"}>
              {activeCount}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
