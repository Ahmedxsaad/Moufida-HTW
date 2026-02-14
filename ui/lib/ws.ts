import type { WSEvent } from "./types";
import { useGraphStore, useCopilotStore, useBackendStore } from "./store";
import { fetchFiles, fetchGraph } from "./api";

const WS_URL = "ws://127.0.0.1:8100/events";

let socket: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectDelay = 1000;

// Debounce refresh so rapid ingestion doesn't spam API calls
let _refreshTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleDataRefresh() {
  if (_refreshTimer) clearTimeout(_refreshTimer);
  _refreshTimer = setTimeout(async () => {
    _refreshTimer = null;
    try {
      const [files, graphData] = await Promise.all([fetchFiles(), fetchGraph()]);
      useBackendStore.getState().setFiles(files);
      useGraphStore.getState().setNodes(graphData.nodes);
      useGraphStore.getState().setEdges(graphData.edges);
    } catch {
      // backend might be busy
    }
  }, 1500);
}

function handleMessage(data: WSEvent) {
  switch (data.type) {
    case "node_added":
      useGraphStore.getState().addNode(data.node);
      scheduleDataRefresh();
      break;
    case "edge_added":
      useGraphStore.getState().addEdge(data.edge);
      break;
    case "index_progress":
      useBackendStore.getState().setIndexProgress(data.percent);
      break;
    case "agent_status":
      useBackendStore.getState().updateAgent(data.name, data.state);
      break;
    case "file_ingested":
      scheduleDataRefresh();
      break;
    case "llm_token": {
      const copilot = useCopilotStore.getState();
      if (!copilot.isStreaming) copilot.startStreaming();
      copilot.appendToken(data.token);
      break;
    }
  }
}

export function connectWebSocket() {
  if (socket?.readyState === WebSocket.OPEN) return;

  try {
    socket = new WebSocket(WS_URL);

    socket.onopen = () => {
      useBackendStore.getState().setConnected(true);
      reconnectDelay = 1000;
    };

    socket.onmessage = (ev) => {
      try {
        const data: WSEvent = JSON.parse(ev.data);
        handleMessage(data);
      } catch {
        // ignore malformed messages
      }
    };

    socket.onclose = () => {
      useBackendStore.getState().setConnected(false);
      scheduleReconnect();
    };

    socket.onerror = () => {
      socket?.close();
    };
  } catch {
    // WebSocket not available (e.g. during SSR)
    scheduleReconnect();
  }
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    reconnectDelay = Math.min(reconnectDelay * 2, 30000);
    connectWebSocket();
  }, reconnectDelay);
}

export function disconnectWebSocket() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  socket?.close();
  socket = null;
}
