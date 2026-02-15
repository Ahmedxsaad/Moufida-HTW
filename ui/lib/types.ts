// ─── Panel & UI Types ────────────────────────────────────────

export type PanelId = "copilot" | "graph" | "files" | "agents" | "settings" | "digest" | "insights" | "search" | "organise";

// ─── Core Memory/Graph Types ─────────────────────────────────

export interface MemoryNode {
  id: string;
  label: string;
  type: string; // file_type from backend: text, pdf, image, audio, etc.
  filePath?: string;
  summary?: string;
  color?: string;
  lastSeen: string;
}

export interface GraphEdge {
  from: string;
  to: string;
  weight: number;
  reason: string;
}

// ─── Copilot Types ───────────────────────────────────────────

export interface CopilotMessage {
  id?: string;
  role: "user" | "assistant" | "system";
  content: string;
  references?: string[];
  timestamp?: number;
}

export interface ChatConversation {
  conversation_id: string;
  title: string;
  created_at: string | null;
  updated_at: string | null;
  messages: CopilotMessage[];
}

export interface ChatConversationSummary {
  conversation_id: string;
  title: string;
  created_at: string | null;
  updated_at: string | null;
  message_count: number;
  last_message: {
    role: string;
    content: string;
    timestamp: number;
  } | null;
}

// ─── Agent Types ─────────────────────────────────────────────

export type AgentState = "idle" | "indexing" | "thinking" | "running" | "error" | "completed";

export interface AgentStatus {
  name: string;
  state: AgentState;
  progress?: number;
  description?: string;
  processedCount?: number;
  taskLabel?: string;
}

// ─── File Types ──────────────────────────────────────────────

export interface IndexedFile {
  path: string;
  name: string;
  file_type: string;
  summary?: string;
  file_size?: number;
  created_at?: string;
  qdrant_id?: number;
  indexedAt?: string;
}

// ─── Backend Types ───────────────────────────────────────────

export interface BackendStatus {
  service: string;
  qdrant_reachable: boolean;
  points_in_qdrant: number | null;
  watched_directories: string[];
}

export interface SearchResult {
  id: number;
  score: number;
  payload: Record<string, unknown>;
  explanation?: string;
}

// ─── Search Service Types ────────────────────────────────────

export interface SearchServiceResult {
  qdrant_id: number;
  score: number;
  file_path: string;
  file_type: string;
  summary?: string;
  ingested_at?: string;
  score_explanation?: Record<string, unknown>;
  explanation?: string;
}

export interface SearchServiceResponse {
  query: string;
  results: SearchServiceResult[];
  count: number;
  execution_time_ms?: number;
  reformulated_query?: string;
  analysis?: Record<string, unknown>;
}

// ─── Organisation Service Types ──────────────────────────────

export interface OrganiseAction {
  action: string;
  source: string;
  destination?: string;
  reason?: string;
}

/** Dry-run response from the organiser */
export interface OrganiseDryRunResult {
  status: "dry_run";
  interpreted_criteria: string;
  custom_description?: string;
  proposed_structure: Record<string, string[]>; // folder → file list
  total_files: number;
  total_folders: number;
  explanation: string;
}

/** Applied response from the organiser */
export interface OrganiseAppliedResult {
  status: "applied";
  interpreted_criteria: string;
  folders_created: string[];
  files_moved: number;
  db_updated: boolean;
  details: Array<{
    old_path: string;
    new_path: string;
    folder: string;
    explanation: string;
  }>;
}

export type OrganiseResult = OrganiseDryRunResult | OrganiseAppliedResult | { error: string };

// ─── WebSocket Event Types ───────────────────────────────────

export type WSEvent =
  | { type: "node_added"; node: MemoryNode }
  | { type: "edge_added"; edge: GraphEdge }
  | { type: "index_progress"; percent: number }
  | { type: "agent_status"; name: string; state: AgentState }
  | { type: "llm_token"; token: string }
  | { type: "file_ingested"; file_path: string; qdrant_id: number; file_type: string };

