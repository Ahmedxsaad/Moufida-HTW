"use client";

import { useEffect, useCallback } from "react";
import { useUIStore } from "@/lib/store";
import { connectWebSocket, disconnectWebSocket } from "@/lib/ws";
import { useClickThrough, useHideOverlay } from "@/lib/tauri";
import Dock from "@/components/Dock";
import CopilotPanel from "@/components/CopilotPanel";
import GraphPanel from "@/components/GraphPanel";
import FilesPanel from "@/components/FilesPanel";
import AgentsPanel from "@/components/AgentsPanel";
import SettingsPanel from "@/components/SettingsPanel";
import BottomHUD from "@/components/BottomHUD";

export default function OverlayShell() {
  const { visiblePanels, hideAllPanels } = useUIStore();
  const { enableCursor, disableCursor } = useClickThrough();
  const hideOverlay = useHideOverlay();

  // Connect WebSocket on mount
  useEffect(() => {
    connectWebSocket();
    return () => disconnectWebSocket();
  }, []);

  // Escape hides all panels; if none open, hide the whole overlay
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (visiblePanels.size > 0) {
          hideAllPanels();
        } else {
          hideOverlay();
        }
      }
    },
    [visiblePanels, hideAllPanels, hideOverlay]
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  // Click on void area → hide overlay entirely (goes to background)
  const handleVoidClick = useCallback(
    (e: React.MouseEvent) => {
      if (e.target === e.currentTarget) {
        hideAllPanels();
        hideOverlay();
      }
    },
    [hideAllPanels, hideOverlay]
  );

  return (
    <div
      className="fixed inset-0 w-screen h-screen"
      style={{ background: "transparent" }}
      onClick={handleVoidClick}
      onMouseEnter={enableCursor}
      onMouseLeave={disableCursor}
    >
      {/* Interactive HUD elements — enable cursor on hover */}
      <div
        onMouseEnter={enableCursor}
        onMouseLeave={disableCursor}
      >
        <Dock />
        <BottomHUD />
      </div>

      {/* Conditional panels */}
      <div
        onMouseEnter={enableCursor}
        onMouseLeave={disableCursor}
      >
        {visiblePanels.has("copilot") && <CopilotPanel />}
        {visiblePanels.has("graph") && <GraphPanel />}
        {visiblePanels.has("files") && <FilesPanel />}
        {visiblePanels.has("agents") && <AgentsPanel />}
        {visiblePanels.has("settings") && <SettingsPanel />}
      </div>
    </div>
  );
}
