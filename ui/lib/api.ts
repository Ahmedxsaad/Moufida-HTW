import type { MemoryNode, GraphEdge, IndexedFile, BackendStatus, SearchResult } from "./types";

const API = "http://127.0.0.1:8100/api";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!res.ok) throw new Error(`API ${res.status}: ${res.statusText}`);
  return res.json();
}

// ─── Status ───────────────────────────────────────────────────

export async function fetchStatus(): Promise<BackendStatus> {
  return request("/status");
}

// ─── Graph ────────────────────────────────────────────────────

export async function fetchGraph(): Promise<{ nodes: MemoryNode[]; edges: GraphEdge[] }> {
  const data = await request<{
    nodes: Array<{ id: number; file_path: string; file_type: string; summary: string; color?: string }>;
    edges: Array<{ source: number; target: number; score: number; natural_explanation?: string }>;
  }>("/graph");

  const nodes: MemoryNode[] = (data.nodes || []).map((n) => ({
    id: String(n.id),
    label: n.file_path?.split("/").pop() || `Node ${n.id}`,
    filePath: n.file_path || "",
    type: n.file_type || "file",
    summary: n.summary,
    color: n.color,
    lastSeen: new Date().toISOString(),
  }));

  const edges: GraphEdge[] = (data.edges || []).map((e) => ({
    from: String(e.source),
    to: String(e.target),
    weight: e.score || 0.5,
    reason: e.natural_explanation || "similar",
  }));

  return { nodes, edges };
}

export async function fetchGraphTimeline(skip = 0, limit = 5000) {
  return request(`/graph/timeline?skip=${skip}&limit=${limit}`);
}

export async function rebuildGraph(): Promise<{ status: string; nodes_processed: number }> {
  return request("/graph/rebuild", { method: "POST" });
}

// ─── Search ───────────────────────────────────────────────────

export async function searchByText(
  query: string,
  limit = 10,
  withExplanation = false
): Promise<SearchResult[]> {
  const data = await request<{ results: SearchResult[] }>("/search/text", {
    method: "POST",
    body: JSON.stringify({ query, limit, with_explanation: withExplanation }),
  });
  return data.results;
}

// ─── Context (for Copilot) ────────────────────────────────────

export async function fetchContext(): Promise<{
  nodes: MemoryNode[];
  summary: string;
}> {
  // Use search endpoint for context
  try {
    const status = await fetchStatus();
    return {
      nodes: [],
      summary: `Connected. ${status.points_in_qdrant ?? 0} files indexed. Dirs: ${status.watched_directories?.join(", ") || "none"}`,
    };
  } catch {
    return { nodes: [], summary: "Backend unreachable" };
  }
}

// ─── Copilot ──────────────────────────────────────────────────

export async function sendCopilotMessage(
  messages: { role: string; content: string }[]
): Promise<void> {
  // Use tools/call to dispatch to search_by_text for now
  const lastUserMsg = [...messages].reverse().find((m) => m.role === "user");
  if (lastUserMsg) {
    await request("/tools/call", {
      method: "POST",
      body: JSON.stringify({
        tool_name: "search_by_text",
        arguments: { query: lastUserMsg.content, limit: 5, with_explanation: true },
      }),
    });
  }
}

// ─── Files ────────────────────────────────────────────────────

export async function fetchFiles(): Promise<IndexedFile[]> {
  const data = await request<{ count: number; metadata: Array<Record<string, unknown>> }>("/metadata");
  return (data.metadata || []).map((m) => ({
    path: String(m.file_path || ""),
    name: String(m.file_path || "").split("/").pop() || "unknown",
    file_type: String(m.file_type || "unknown"),
    summary: String(m.summary || ""),
    file_size: Number(m.file_size || 0),
    created_at: String(m.created_at || ""),
    qdrant_id: Number(m.qdrant_id || 0),
    indexedAt: String(m.created_at || new Date().toISOString()),
  }));
}

export async function fetchFileDetail(qdrantId: number): Promise<Record<string, unknown>> {
  return request(`/metadata/${qdrantId}`);
}

// ─── File Serving ─────────────────────────────────────────────

/**
 * Get a blob URL for a raw file (image, PDF, audio, video).
 * The backend serves the actual file bytes.
 */
export async function fetchFileBlobUrl(filePath: string): Promise<string> {
  const res = await fetch(`${API}/file/serve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ file_path: filePath }),
  });
  if (!res.ok) throw new Error(`File serve ${res.status}`);
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

// ─── Ingest ───────────────────────────────────────────────────

export async function ingestDirectory(directory: string) {
  return request("/ingest/directory", {
    method: "POST",
    body: JSON.stringify({ directory }),
  });
}

export async function ingestFile(filePath: string) {
  return request("/ingest/file", {
    method: "POST",
    body: JSON.stringify({ directory: filePath }),
  });
}

export async function ingestUrl(url: string) {
  return request("/ingest/url", {
    method: "POST",
    body: JSON.stringify({ url }),
  });
}

export async function ingestAllWatched() {
  return request("/ingest/watched", { method: "POST" });
}

// ─── Config (watched dirs) ────────────────────────────────────

export async function fetchWatchedDirs(): Promise<string[]> {
  const data = await request<{ watched_directories: string[] }>("/config/directories");
  return data.watched_directories;
}

export async function addWatchedDir(directory: string) {
  return request("/config/directories", {
    method: "POST",
    body: JSON.stringify({ directory }),
  });
}

export async function removeWatchedDir(directory: string) {
  return request("/config/directories", {
    method: "DELETE",
    body: JSON.stringify({ directory }),
  });
}

// ─── Tools ────────────────────────────────────────────────────

export async function callTool(toolName: string, args: Record<string, unknown>) {
  return request("/tools/call", {
    method: "POST",
    body: JSON.stringify({ tool_name: toolName, arguments: args }),
  });
}

export async function fetchToolsList() {
  return request<{ tools: Array<{ name: string; description: string; parameters: unknown }> }>("/tools");
}

// ─── Modality Colors ──────────────────────────────────────────

export async function fetchModalityColors(): Promise<Record<string, string>> {
  const data = await request<{ colors: Record<string, string> }>("/graph/modality-colors");
  return data.colors;
}

// ─── Weekly Digest ────────────────────────────────────────────

export interface WeeklyDigest {
  week_range: string;
  executive_summary: string;
  recurring_topics: string[];
  forgotten_intentions: string[];
  reminders: string[];
  interests: string[];
  highlights: string[];
}

export async function fetchLatestDigest(): Promise<WeeklyDigest | null> {
  const data = await request<WeeklyDigest & { detail?: string }>("/weekly-digest/latest");
  if (data.detail) return null;
  return data;
}

export async function fetchDigestByWeek(weekStart: string): Promise<WeeklyDigest | null> {
  const data = await request<WeeklyDigest & { detail?: string }>(`/weekly-digest/${weekStart}`);
  if (data.detail) return null;
  return data;
}

export async function generateDigest(): Promise<WeeklyDigest> {
  return request<WeeklyDigest>("/weekly-digest/generate", { method: "POST" });
}
