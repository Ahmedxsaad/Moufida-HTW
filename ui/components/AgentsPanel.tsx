"use client";
// ============================================================
// AgentsPanel — agent cards with lucide icons + backend integration
// ============================================================

import React, { useState, useCallback, useEffect } from "react";
import { Search, Cpu, FolderSearch, Link2, Play, Square } from "lucide-react";
import { useBackendStore } from "@/lib/store";
import { ingestAllWatched, fetchFiles, fetchStatus } from "@/lib/api";
import type { AgentStatus, AgentState } from "@/lib/types";

const INITIAL_AGENTS: AgentStatus[] = [
  {
    name: "File Indexer",
    state: "idle",
    description: "Ingests and indexes files from watched directories",
    progress: 0,
    processedCount: 0,
    taskLabel: "Waiting…",
  },
  {
    name: "Graph Builder",
    state: "idle",
    description: "Builds similarity graph between indexed files",
    progress: 0,
    processedCount: 0,
    taskLabel: "Idle",
  },
  {
    name: "Search Agent",
    state: "idle",
    description: "Performs semantic search across all modalities",
    progress: 0,
    processedCount: 0,
    taskLabel: "Idle",
  },
];

const ICON_MAP: Record<string, React.ElementType> = {
  "File Indexer": FolderSearch,
  "Graph Builder": Link2,
  "Search Agent": Search,
};

const STATUS_COLORS: Record<AgentState, string> = {
  running: "bg-purple-500",
  indexing: "bg-yellow-400",
  thinking: "bg-violet-400",
  idle: "bg-gray-500",
  completed: "bg-cyan-400",
  error: "bg-red-500",
};

export default function AgentsPanel() {
  const { agents: backendAgents, setAgents, connected } = useBackendStore();
  const [localAgents, setLocalAgents] = useState<AgentStatus[]>(INITIAL_AGENTS);

  // Merge backend agents with local state
  const agents = localAgents.map((la) => {
    const ba = backendAgents.find((a) => a.name === la.name);
    return ba ? { ...la, state: ba.state } : la;
  });

  const runAgent = useCallback(
    async (agentName: string) => {
      setLocalAgents((prev) =>
        prev.map((a) =>
          a.name === agentName
            ? { ...a, state: "running" as AgentState, progress: 0, taskLabel: "Running…" }
            : a,
        ),
      );

      try {
        if (agentName === "File Indexer") {
          await ingestAllWatched();
          const files = await fetchFiles();
          useBackendStore.getState().setFiles(files);
          setLocalAgents((prev) =>
            prev.map((a) =>
              a.name === agentName
                ? { ...a, state: "completed", progress: 100, processedCount: files.length, taskLabel: "Completed" }
                : a,
            ),
          );
        } else if (agentName === "Graph Builder") {
          const res = await fetch("http://127.0.0.1:8100/api/graph/rebuild", { method: "POST" });
          const data = await res.json();
          setLocalAgents((prev) =>
            prev.map((a) =>
              a.name === agentName
                ? { ...a, state: "completed", progress: 100, processedCount: data.nodes_processed || 0, taskLabel: "Completed" }
                : a,
            ),
          );
        } else {
          // Simulate for search agent
          await new Promise((r) => setTimeout(r, 1000));
          setLocalAgents((prev) =>
            prev.map((a) =>
              a.name === agentName
                ? { ...a, state: "completed", progress: 100, taskLabel: "Ready" }
                : a,
            ),
          );
        }
      } catch (err) {
        setLocalAgents((prev) =>
          prev.map((a) =>
            a.name === agentName
              ? { ...a, state: "error", taskLabel: `Error: ${err}` }
              : a,
          ),
        );
      }
    },
    [],
  );

  // Refresh status on mount
  useEffect(() => {
    fetchStatus()
      .then((status) => {
        if (status.points_in_qdrant && status.points_in_qdrant > 0) {
          setLocalAgents((prev) =>
            prev.map((a) =>
              a.name === "File Indexer"
                ? { ...a, state: "completed", progress: 100, processedCount: status.points_in_qdrant!, taskLabel: "Indexed" }
                : a,
            ),
          );
        }
      })
      .catch(() => {});
  }, []);

  return (
    <div className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-lg font-bold text-white">
        <Cpu size={20} className="text-purple-400" />
        AI Agents
      </h2>
      <p className="text-xs text-gray-500">
        {connected ? "Connected to backend" : "Backend offline"} — autonomous agents that process your files
      </p>

      <div className="mt-2 flex flex-col gap-3">
        {agents.map((agent) => {
          const Icon = ICON_MAP[agent.name] ?? Search;
          return (
            <div
              key={agent.name}
              className="rounded-xl border border-white/10 bg-white/[0.03] p-4 transition hover:border-white/20"
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="rounded-lg bg-white/5 p-2">
                    <Icon size={18} className="text-purple-400" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-white">{agent.name}</span>
                      <span className={`h-2 w-2 rounded-full ${STATUS_COLORS[agent.state]}`} />
                    </div>
                    <p className="text-xs text-gray-500">{agent.description}</p>
                  </div>
                </div>
                {agent.state !== "running" && agent.state !== "indexing" ? (
                  <button
                    onClick={() => runAgent(agent.name)}
                    disabled={!connected}
                    className="rounded-lg p-1.5 text-gray-400 transition hover:bg-white/10 hover:text-purple-400 disabled:opacity-30 cursor-pointer"
                    aria-label={`Start ${agent.name}`}
                  >
                    <Play size={14} />
                  </button>
                ) : (
                  <button
                    onClick={() =>
                      setLocalAgents((prev) =>
                        prev.map((a) =>
                          a.name === agent.name ? { ...a, state: "idle", progress: 0, taskLabel: "Stopped" } : a,
                        ),
                      )
                    }
                    className="rounded-lg p-1.5 text-gray-400 transition hover:bg-white/10 hover:text-red-400 cursor-pointer"
                    aria-label={`Stop ${agent.name}`}
                  >
                    <Square size={14} />
                  </button>
                )}
              </div>

              {/* Progress */}
              <div className="mt-3">
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="text-gray-400">{agent.taskLabel}</span>
                  {(agent.processedCount ?? 0) > 0 && (
                    <span className="font-mono text-purple-400">{agent.processedCount} files</span>
                  )}
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-purple-500 transition-all duration-300"
                    style={{ width: `${agent.progress ?? 0}%` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
