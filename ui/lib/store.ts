import { create } from "zustand";
import type { PanelId, MemoryNode, GraphEdge, CopilotMessage, AgentStatus, IndexedFile } from "./types";

// ─── UI Store ─────────────────────────────────────────────────

interface UIState {
  visiblePanels: Set<PanelId>;
  togglePanel: (id: PanelId) => void;
  showPanel: (id: PanelId) => void;
  hidePanel: (id: PanelId) => void;
  hideAllPanels: () => void;
  dockPosition: { x: number; y: number };
  setDockPosition: (pos: { x: number; y: number }) => void;
}

export const useUIStore = create<UIState>((set) => ({
  visiblePanels: new Set<PanelId>(),
  togglePanel: (id) =>
    set((s) => {
      const next = new Set(s.visiblePanels);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { visiblePanels: next };
    }),
  showPanel: (id) =>
    set((s) => {
      const next = new Set(s.visiblePanels);
      next.add(id);
      return { visiblePanels: next };
    }),
  hidePanel: (id) =>
    set((s) => {
      const next = new Set(s.visiblePanels);
      next.delete(id);
      return { visiblePanels: next };
    }),
  hideAllPanels: () => set({ visiblePanels: new Set() }),
  dockPosition: { x: 20, y: 20 },
  setDockPosition: (pos) => set({ dockPosition: pos }),
}));

// ─── Graph Store ──────────────────────────────────────────────

interface GraphState {
  nodes: Map<string, MemoryNode>;
  edges: GraphEdge[];
  focusedNodeId: string | null;
  addNode: (node: MemoryNode) => void;
  addEdge: (edge: GraphEdge) => void;
  setNodes: (nodes: MemoryNode[]) => void;
  setEdges: (edges: GraphEdge[]) => void;
  focusNode: (id: string | null) => void;
}

export const useGraphStore = create<GraphState>((set) => ({
  nodes: new Map(),
  edges: [],
  focusedNodeId: null,
  addNode: (node) =>
    set((s) => {
      const next = new Map(s.nodes);
      next.set(node.id, node);
      return { nodes: next };
    }),
  addEdge: (edge) =>
    set((s) => ({ edges: [...s.edges, edge] })),
  setNodes: (nodes) =>
    set(() => {
      const m = new Map<string, MemoryNode>();
      nodes.forEach((n) => m.set(n.id, n));
      return { nodes: m };
    }),
  setEdges: (edges) => set({ edges }),
  focusNode: (id) => set({ focusedNodeId: id }),
}));

// ─── Copilot Store ────────────────────────────────────────────

interface CopilotState {
  messages: CopilotMessage[];
  streamingContent: string;
  isStreaming: boolean;
  addMessage: (msg: CopilotMessage) => void;
  appendToken: (token: string) => void;
  startStreaming: () => void;
  finishStreaming: () => void;
  clearChat: () => void;
}

export const useCopilotStore = create<CopilotState>((set) => ({
  messages: [],
  streamingContent: "",
  isStreaming: false,
  addMessage: (msg) =>
    set((s) => ({ messages: [...s.messages, msg] })),
  appendToken: (token) =>
    set((s) => ({ streamingContent: s.streamingContent + token })),
  startStreaming: () =>
    set({ isStreaming: true, streamingContent: "" }),
  finishStreaming: () =>
    set((s) => ({
      isStreaming: false,
      messages: [
        ...s.messages,
        { role: "assistant", content: s.streamingContent },
      ],
      streamingContent: "",
    })),
  clearChat: () => set({ messages: [], streamingContent: "", isStreaming: false }),
}));

// ─── Backend Status Store ─────────────────────────────────────

interface BackendState {
  connected: boolean;
  indexProgress: number;
  agents: AgentStatus[];
  files: IndexedFile[];
  setConnected: (v: boolean) => void;
  setIndexProgress: (p: number) => void;
  updateAgent: (name: string, state: AgentStatus["state"]) => void;
  setFiles: (files: IndexedFile[]) => void;
}

export const useBackendStore = create<BackendState>((set) => ({
  connected: false,
  indexProgress: 0,
  agents: [],
  files: [],
  setConnected: (v) => set({ connected: v }),
  setIndexProgress: (p) => set({ indexProgress: p }),
  updateAgent: (name, state) =>
    set((s) => {
      const idx = s.agents.findIndex((a) => a.name === name);
      if (idx >= 0) {
        const next = [...s.agents];
        next[idx] = { ...next[idx], state };
        return { agents: next };
      }
      return { agents: [...s.agents, { name, state }] };
    }),
  setFiles: (files) => set({ files }),
}));
