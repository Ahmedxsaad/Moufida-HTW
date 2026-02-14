import type { MemoryNode, GraphEdge, IndexedFile } from "./types";

const API = "http://127.0.0.1:8000";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!res.ok) throw new Error(`API ${res.status}: ${res.statusText}`);
  return res.json();
}

// ─── Graph ────────────────────────────────────────────────────

export async function fetchGraph(
  center?: string,
  depth = 2
): Promise<{ nodes: MemoryNode[]; edges: GraphEdge[] }> {
  const params = new URLSearchParams({ depth: String(depth) });
  if (center) params.set("center", center);
  return request(`/graph?${params}`);
}

// ─── Search ───────────────────────────────────────────────────

export async function searchMemories(
  q: string
): Promise<MemoryNode[]> {
  return request(`/search?q=${encodeURIComponent(q)}`);
}

// ─── Context ──────────────────────────────────────────────────

export async function fetchContext(): Promise<{
  nodes: MemoryNode[];
  summary: string;
}> {
  return request("/context");
}

// ─── Copilot ──────────────────────────────────────────────────

export async function sendCopilotMessage(
  messages: { role: string; content: string }[]
): Promise<void> {
  // Fire and forget — response streams via WebSocket
  await request("/copilot", {
    method: "POST",
    body: JSON.stringify({ messages }),
  });
}

// ─── Files ────────────────────────────────────────────────────

export async function fetchFiles(): Promise<IndexedFile[]> {
  return request("/files");
}
