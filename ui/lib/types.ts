// ─── Core Types ───────────────────────────────────────────────

export interface MemoryNode {
  id: string;
  label: string;
  type: "file" | "note" | "conversation" | "web" | "agent";
  lastSeen: string;
}

export interface GraphEdge {
  from: string;
  to: string;
  weight: number;
  reason: string;
}

export interface CopilotMessage {
  role: "user" | "assistant" | "system";
  content: string;
  references?: string[];
}

export interface AgentStatus {
  name: string;
  state: "idle" | "indexing" | "thinking" | "running" | "error";
}

export interface IndexedFile {
  path: string;
  name: string;
  indexedAt: string;
}

export type PanelId = "copilot" | "graph" | "files" | "agents" | "settings";

// ─── WebSocket Event Types ────────────────────────────────────

export type WSEvent =
  | { type: "node_added"; node: MemoryNode }
  | { type: "edge_added"; edge: GraphEdge }
  | { type: "index_progress"; percent: number }
  | { type: "agent_status"; name: string; state: AgentStatus["state"] }
  | { type: "llm_token"; token: string };
