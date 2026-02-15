import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  PanelId,
  MemoryNode,
  GraphEdge,
  CopilotMessage,
  AgentStatus,
  AgentState,
  IndexedFile,
} from "./types";

// ─── UI Store ─────────────────────────────────────────────────

interface UIState {
  visiblePanels: Set<PanelId>;
  activePanel: PanelId | null;
  togglePanel: (id: PanelId) => void;
  showPanel: (id: PanelId) => void;
  hidePanel: (id: PanelId) => void;
  hideAllPanels: () => void;
  setActivePanel: (id: PanelId | null) => void;
}

export const useUIStore = create<UIState>((set) => ({
  visiblePanels: new Set<PanelId>(),
  activePanel: null,
  togglePanel: (id) =>
    set((s) => {
      const isActive = s.activePanel === id;
      return { activePanel: isActive ? null : id };
    }),
  showPanel: (id) => set({ activePanel: id }),
  hidePanel: (id) =>
    set((s) => ({
      activePanel: s.activePanel === id ? null : s.activePanel,
    })),
  hideAllPanels: () => set({ activePanel: null }),
  setActivePanel: (id) => set({ activePanel: id }),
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
  setMessages: (messages: CopilotMessage[]) => void;
  addMessage: (msg: CopilotMessage) => void;
  appendToken: (token: string) => void;
  startStreaming: () => void;
  finishStreaming: () => void;
  cancelStreaming: () => void;
  clearChat: () => void;
}

export const useCopilotStore = create<CopilotState>((set) => ({
  messages: [],
  streamingContent: "",
  isStreaming: false,
  setMessages: (messages) => set({ messages }),
  addMessage: (msg) =>
    set((s) => ({ messages: [...s.messages, msg] })),
  appendToken: (token) =>
    set((s) => ({ streamingContent: s.streamingContent + token })),
  startStreaming: () =>
    set({ isStreaming: true, streamingContent: "" }),
  finishStreaming: () =>
    set((s) => ({
      isStreaming: false,
      messages: s.streamingContent.trim()
        ? [...s.messages, { role: "assistant" as const, content: s.streamingContent }]
        : s.messages,
      streamingContent: "",
    })),
  cancelStreaming: () => set({ isStreaming: false, streamingContent: "" }),
  clearChat: () => set({ messages: [], streamingContent: "", isStreaming: false }),
}));

// ─── Backend Status Store ─────────────────────────────────────

interface BackendState {
  connected: boolean;
  indexProgress: number;
  agents: AgentStatus[];
  files: IndexedFile[];
  pointCount: number | null;
  watchedDirs: string[];
  setConnected: (v: boolean) => void;
  setIndexProgress: (p: number) => void;
  updateAgent: (name: string, state: AgentState) => void;
  setAgents: (agents: AgentStatus[]) => void;
  setFiles: (files: IndexedFile[]) => void;
  setPointCount: (n: number | null) => void;
  setWatchedDirs: (dirs: string[]) => void;
}

export const useBackendStore = create<BackendState>((set) => ({
  connected: false,
  indexProgress: 0,
  agents: [],
  files: [],
  pointCount: null,
  watchedDirs: [],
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
  setAgents: (agents) => set({ agents }),
  setFiles: (files) => set({ files }),
  setPointCount: (n) => set({ pointCount: n }),
  setWatchedDirs: (dirs) => set({ watchedDirs: dirs }),
}));

// ─── UI Settings Store (Persisted) ─────────────────────────

interface UISettingsState {
  overlayOpacity: number;
  animSpeed: number;
  enableBlur: boolean;
  enableAnimations: boolean;
  humanInLoopEnabled: boolean;
  overlayHotkeys: string;
  llmBaseUrl: string;
  llmModel: string;
  setOverlayOpacity: (value: number) => void;
  setAnimSpeed: (value: number) => void;
  setEnableBlur: (value: boolean) => void;
  setEnableAnimations: (value: boolean) => void;
  setHumanInLoopEnabled: (value: boolean) => void;
  setOverlayHotkeys: (value: string) => void;
  setLlmBaseUrl: (value: string) => void;
  setLlmModel: (value: string) => void;
  resetSettings: () => void;
}

export const useUISettingsStore = create<UISettingsState>()(
  persist(
    (set) => ({
      overlayOpacity: 85,
      animSpeed: 250,
      enableBlur: true,
      enableAnimations: true,
      humanInLoopEnabled: true,
      overlayHotkeys: "Ctrl+Space, Ctrl+Shift+Space, F8",
      llmBaseUrl: "https://a34b-196-179-209-90.ngrok-free.app",
      llmModel: "qwen3:4b-thinking-2507-q4_K_M",
      setOverlayOpacity: (overlayOpacity) => set({ overlayOpacity }),
      setAnimSpeed: (animSpeed) => set({ animSpeed }),
      setEnableBlur: (enableBlur) => set({ enableBlur }),
      setEnableAnimations: (enableAnimations) => set({ enableAnimations }),
      setHumanInLoopEnabled: (humanInLoopEnabled) => set({ humanInLoopEnabled }),
      setOverlayHotkeys: (overlayHotkeys) => set({ overlayHotkeys }),
      setLlmBaseUrl: (llmBaseUrl) => set({ llmBaseUrl }),
      setLlmModel: (llmModel) => set({ llmModel }),
      resetSettings: () =>
        set({
          overlayOpacity: 85,
          animSpeed: 250,
          enableBlur: true,
          enableAnimations: true,
          humanInLoopEnabled: true,
          overlayHotkeys: "Ctrl+Space, Ctrl+Shift+Space, F8",
          llmBaseUrl: "https://a34b-196-179-209-90.ngrok-free.app",
          llmModel: "qwen3:4b-thinking-2507-q4_K_M",
        }),
    }),
    {
      name: "copp-ui-settings",
    },
  ),
);
