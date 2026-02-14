import type { WSEvent } from "./types";
import { useGraphStore } from "./store";
import { useCopilotStore } from "./store";
import { useBackendStore } from "./store";

const WS_URL = "ws://127.0.0.1:8000/events";

let socket: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectDelay = 1000;

function handleMessage(data: WSEvent) {
  switch (data.type) {
    case "node_added":
      useGraphStore.getState().addNode(data.node);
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
