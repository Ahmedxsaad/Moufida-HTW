"use client";

import { useBackendStore } from "@/lib/store";

const stateColors: Record<string, string> = {
  idle: "text-cyber-dim",
  indexing: "text-cyber-yellow",
  thinking: "text-cyber-magenta",
  running: "text-cyber-green",
  error: "text-cyber-orange",
};

const stateDots: Record<string, string> = {
  idle: "bg-cyber-dim",
  indexing: "bg-cyber-yellow pulse-glow",
  thinking: "bg-cyber-magenta pulse-glow",
  running: "bg-cyber-green pulse-glow",
  error: "bg-cyber-orange",
};

export default function AgentsPanel() {
  const agents = useBackendStore((s) => s.agents);

  return (
    <div className="glass-panel panel-enter fixed top-16 left-4 bottom-16 w-[320px] flex flex-col z-[900]">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-cyber-border">
        <span className="text-lg">🤖</span>
        <span className="text-sm font-semibold text-cyber-cyan neon-text">AGENTS</span>
        <div className="flex-1" />
        <span className="text-[10px] text-cyber-dim">
          {agents.filter((a) => a.state === "running" || a.state === "indexing" || a.state === "thinking").length} active
        </span>
      </div>

      {/* Agent list */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {agents.length === 0 ? (
          <div className="flex items-center justify-center h-32 text-cyber-dim text-xs">
            No agents registered
          </div>
        ) : (
          agents.map((agent, i) => (
            <div
              key={i}
              className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-cyber-cyan/8 transition-colors"
            >
              <div className={`w-2 h-2 rounded-full ${stateDots[agent.state] || stateDots.idle}`} />
              <div className="flex-1 min-w-0">
                <div className="text-sm text-cyber-text font-medium truncate">
                  {agent.name}
                </div>
              </div>
              <div className={`text-[10px] font-medium uppercase ${stateColors[agent.state] || stateColors.idle}`}>
                {agent.state}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
