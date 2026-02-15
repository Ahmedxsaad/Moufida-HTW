import type {
  MemoryNode,
  GraphEdge,
  IndexedFile,
  BackendStatus,
  SearchResult,
  CopilotMessage,
  ChatConversation,
  ChatConversationSummary,
  SearchServiceResult,
  SearchServiceResponse,
  OrganiseResult,
} from "./types";

const API = "http://127.0.0.1:8100/api";
const SEARCH_API = "http://127.0.0.1:8400/api";
const ORG_API = "http://127.0.0.1:8200/api";
const COPILOT_API = "http://127.0.0.1:8300/api";
const DEFAULT_LLM_BASE_URL = process.env.NEXT_PUBLIC_LLM_BASE_URL || "https://a34b-196-179-209-90.ngrok-free.app";
const DEFAULT_LLM_MODEL = process.env.NEXT_PUBLIC_LLM_MODEL || "qwen3:4b-thinking-2507-q4_K_M";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!res.ok) throw new Error(`API ${res.status}: ${res.statusText}`);
  return res.json();
}

async function searchRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${SEARCH_API}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!res.ok) throw new Error(`Search API ${res.status}: ${res.statusText}`);
  return res.json();
}

async function orgRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${ORG_API}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!res.ok) throw new Error(`Org API ${res.status}: ${res.statusText}`);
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

export async function fetchConversation(
  conversationId: string,
  limit = 200,
): Promise<ChatConversation> {
  return request(`/chat/conversations/${encodeURIComponent(conversationId)}?limit=${limit}`);
}

export async function appendConversationMessage(
  conversationId: string,
  message: CopilotMessage,
  title = "Copilot",
): Promise<void> {
  await request(`/chat/conversations/${encodeURIComponent(conversationId)}/messages`, {
    method: "POST",
    body: JSON.stringify({ message, title }),
  });
}

export async function clearConversation(conversationId: string): Promise<void> {
  await request(`/chat/conversations/${encodeURIComponent(conversationId)}`, {
    method: "DELETE",
  });
}

export async function listConversations(limit = 50): Promise<ChatConversationSummary[]> {
  const data = await request<{ conversations: ChatConversationSummary[] }>(`/chat/conversations?limit=${limit}`);
  return data.conversations || [];
}

export async function createConversation(conversationId: string, title = "Copilot"): Promise<void> {
  await request(`/chat/conversations/${encodeURIComponent(conversationId)}`, {
    method: "POST",
    body: JSON.stringify({ title }),
  });
}

export async function renameConversation(conversationId: string, title: string): Promise<void> {
  await request(`/chat/conversations/${encodeURIComponent(conversationId)}`, {
    method: "PATCH",
    body: JSON.stringify({ title }),
  });
}

// ─── Hosted LLM (ngrok) ─────────────────────────────────────

interface HostedLLMGenerateResponse {
  response?: string;
  text?: string;
  output?: string;
}

interface HostedLLMStreamChunk {
  response?: string;
  text?: string;
  output?: string;
  thinking?: string;
  done?: boolean;
}

function extractJsonObjectsFromBuffer(buffer: string): { objects: HostedLLMStreamChunk[]; rest: string } {
  const objects: HostedLLMStreamChunk[] = [];
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaping = false;
  let lastConsumed = -1;

  for (let index = 0; index < buffer.length; index++) {
    const char = buffer[index];

    if (inString) {
      if (escaping) {
        escaping = false;
      } else if (char === "\\") {
        escaping = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }

    if (char === "{") {
      if (depth === 0) {
        start = index;
      }
      depth += 1;
    } else if (char === "}") {
      if (depth > 0) {
        depth -= 1;
        if (depth === 0 && start >= 0) {
          const raw = buffer.slice(start, index + 1);
          try {
            objects.push(JSON.parse(raw) as HostedLLMStreamChunk);
            lastConsumed = index;
          } catch {
            // ignore malformed frame and continue scanning
          }
          start = -1;
        }
      }
    }
  }

  const rest = lastConsumed >= 0 ? buffer.slice(lastConsumed + 1) : buffer;
  return { objects, rest };
}

export async function generateWithHostedLLM(
  prompt: string,
  options?: { model?: string; baseUrl?: string; timeoutMs?: number }
): Promise<string> {
  const timeoutMs = options?.timeoutMs ?? 30000;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const baseUrl = (options?.baseUrl || DEFAULT_LLM_BASE_URL).replace(/\/$/, "");
  const model = options?.model || DEFAULT_LLM_MODEL;

  try {
    const res = await fetch(`${baseUrl}/api/generate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "ngrok-skip-browser-warning": "true",
      },
      body: JSON.stringify({
        model,
        prompt,
        stream: false,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`LLM ${res.status}: ${res.statusText}`);
    }

    const data = (await res.json()) as HostedLLMGenerateResponse;
    const text = (data.response || data.text || data.output || "").trim();

    if (!text) {
      throw new Error("LLM returned empty response");
    }

    return text;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("LLM request timed out");
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function streamWithHostedLLM(
  prompt: string,
  options: {
    onToken: (token: string) => void;
    model?: string;
    baseUrl?: string;
    timeoutMs?: number;
    signal?: AbortSignal;
  }
): Promise<void> {
  const timeoutMs = options.timeoutMs ?? 30000;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const effectiveSignal = options.signal
    ? AbortSignal.any([options.signal, controller.signal])
    : controller.signal;
  const baseUrl = (options.baseUrl || DEFAULT_LLM_BASE_URL).replace(/\/$/, "");
  const model = options.model || DEFAULT_LLM_MODEL;
  let emittedResponseTokens = 0;

  try {
    const res = await fetch(`${baseUrl}/api/generate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "ngrok-skip-browser-warning": "true",
      },
      body: JSON.stringify({
        model,
        prompt,
        stream: true,
      }),
      signal: effectiveSignal,
    });

    if (!res.ok) {
      throw new Error(`LLM ${res.status}: ${res.statusText}`);
    }

    if (!res.body) {
      throw new Error("LLM stream unavailable");
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const parsed = extractJsonObjectsFromBuffer(buffer);
      buffer = parsed.rest;

      for (const chunk of parsed.objects) {
        const token = (chunk.response || chunk.text || chunk.output || "").trim();
        if (token) {
          emittedResponseTokens += 1;
          options.onToken(token);
        }
      }
    }

    if (buffer.trim()) {
      const parsedTail = extractJsonObjectsFromBuffer(buffer);
      for (const chunk of parsedTail.objects) {
        const token = (chunk.response || chunk.text || chunk.output || "").trim();
        if (token) {
          emittedResponseTokens += 1;
          options.onToken(token);
        }
      }
    }

    if (emittedResponseTokens === 0) {
      const fallback = await generateWithHostedLLM(prompt, {
        model,
        baseUrl,
        timeoutMs,
      });
      if (!fallback.trim()) {
        throw new Error("LLM stream returned no response content");
      }
      options.onToken(fallback);
    }
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("LLM stream timed out");
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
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

// ─── Knowledge Gaps ───────────────────────────────────────────

export interface KnowledgeGap {
  id: string;
  topic_name: string;
  gap_type: string;
  description: string;
  severity_score: number;
  supporting_memory_ids: string[];
  created_at: string;
  resolved: boolean;
}

export async function fetchKnowledgeGaps(): Promise<KnowledgeGap[]> {
  return request<KnowledgeGap[]>("/knowledge-gaps");
}

export async function fetchHighSeverityGaps(): Promise<KnowledgeGap[]> {
  return request<KnowledgeGap[]>("/knowledge-gaps/high-severity");
}

export async function resolveKnowledgeGap(gapId: string): Promise<void> {
  await request(`/knowledge-gaps/${gapId}/resolve`, { method: "POST" });
}

// ─── Search Service (port 8400) ───────────────────────────────

export async function searchServiceSearch(
  query: string,
  options?: { limit?: number; file_type?: string; score_threshold?: number; with_explanation?: boolean }
): Promise<SearchServiceResponse> {
  return searchRequest<SearchServiceResponse>("/search", {
    method: "POST",
    body: JSON.stringify({
      query,
      limit: options?.limit ?? 20,
      file_type: options?.file_type,
      score_threshold: options?.score_threshold,
      with_explanation: options?.with_explanation ?? false,
    }),
  });
}

export async function searchServiceAgentSearch(
  query: string,
  options?: { limit?: number; file_type?: string; score_threshold?: number }
): Promise<SearchServiceResponse> {
  return searchRequest<SearchServiceResponse>("/agent/search", {
    method: "POST",
    body: JSON.stringify({
      query,
      limit: options?.limit ?? 20,
      file_type: options?.file_type,
      score_threshold: options?.score_threshold,
      explain: true,
    }),
  });
}

export async function searchServiceSimilar(
  qdrantId: number,
  limit = 10
): Promise<{ results: SearchServiceResult[]; count: number }> {
  return searchRequest(`/search/similar/${qdrantId}?limit=${limit}`);
}

export async function searchServiceStatus(): Promise<{
  status: string;
  qdrant_connected: boolean;
  mongodb_connected: boolean;
  collection_exists: boolean;
  total_documents: number;
}> {
  return searchRequest("/status");
}

export async function searchServiceStats(): Promise<Record<string, unknown>> {
  return searchRequest("/stats");
}

export async function searchServiceDocuments(
  options?: { limit?: number; skip?: number; file_type?: string }
): Promise<{ documents: Record<string, unknown>[]; count: number }> {
  const params = new URLSearchParams();
  if (options?.limit) params.set("limit", String(options.limit));
  if (options?.skip) params.set("skip", String(options.skip));
  if (options?.file_type) params.set("file_type", options.file_type);
  return searchRequest(`/documents?${params}`);
}

// ─── Organisation Service (port 8200) ─────────────────────────

export async function organiseFiles(
  query: string,
  rootDirectory: string,
  dryRun = true
): Promise<OrganiseResult> {
  return orgRequest<OrganiseResult>("/organise", {
    method: "POST",
    body: JSON.stringify({ query, root_directory: rootDirectory, dry_run: dryRun }),
  });
}

export async function confirmOrganise(
  query: string,
  rootDirectory: string
): Promise<OrganiseResult> {
  return orgRequest<OrganiseResult>("/organise/confirm", {
    method: "POST",
    body: JSON.stringify({ query, root_directory: rootDirectory }),
  });
}

export async function orgServiceStatus(): Promise<{
  service: string;
  qdrant_reachable: boolean;
  points_in_qdrant: number | null;
  mongo_reachable: boolean;
}> {
  return orgRequest("/status");
}

export async function orgServiceMetadata(
  options?: { skip?: number; limit?: number }
): Promise<{ count: number; metadata: Record<string, unknown>[] }> {
  const params = new URLSearchParams();
  if (options?.skip) params.set("skip", String(options.skip));
  if (options?.limit) params.set("limit", String(options.limit));
  return orgRequest(`/metadata?${params}`);
}

export async function orgServiceDirMetadata(
  rootDirectory: string
): Promise<{ count: number; metadata: Record<string, unknown>[] }> {
  return orgRequest(`/metadata/directory?root_directory=${encodeURIComponent(rootDirectory)}`);
}

// ─── Copilot Voice Service (port 8300) ────────────────────────

async function copilotRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${COPILOT_API}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!res.ok) throw new Error(`Copilot API ${res.status}: ${res.statusText}`);
  return res.json();
}

/** Send audio to the copilot STT endpoint and get transcribed text back. */
export async function copilotSTT(audioBlob: Blob): Promise<string> {
  const formData = new FormData();
  formData.append("audio", audioBlob, "recording.webm");

  const res = await fetch(`${COPILOT_API}/stt`, {
    method: "POST",
    body: formData,
    // No Content-Type header — browser sets multipart boundary automatically
  });
  if (!res.ok) throw new Error(`STT ${res.status}: ${res.statusText}`);
  const data = await res.json();
  return data.text || "";
}

/** Send text to the copilot TTS endpoint and get a playable audio Blob back. */
export async function copilotTTS(text: string): Promise<Blob> {
  const res = await fetch(`${COPILOT_API}/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) throw new Error(`TTS ${res.status}: ${res.statusText}`);
  return res.blob();
}

/** Chat with the copilot LLM (text only, no streaming). */
export async function copilotChat(
  message: string,
  history: { role: string; content: string }[] = [],
): Promise<string> {
  const data = await copilotRequest<{ reply: string }>("/chat", {
    method: "POST",
    body: JSON.stringify({ message, history }),
  });
  return data.reply;
}

/** Health check for the copilot voice service. */
export async function copilotServiceStatus(): Promise<{
  service: string;
  piper_tts_ready: boolean;
  whisper_stt_ready: boolean;
}> {
  return copilotRequest("/status");
}

/** Full voice pipeline: audio → STT → LLM → TTS in one request. */
export async function copilotVoice(
  audioBlob: Blob,
  history: { role: string; content: string }[] = [],
): Promise<{ transcription: string; reply: string; audio_b64: string; error?: string }> {
  const formData = new FormData();
  formData.append("audio", audioBlob, "recording.wav");
  formData.append("history", JSON.stringify(history));

  const res = await fetch(`${COPILOT_API}/voice`, {
    method: "POST",
    body: formData,
  });
  if (!res.ok) throw new Error(`Voice API ${res.status}: ${res.statusText}`);
  return res.json();
}
