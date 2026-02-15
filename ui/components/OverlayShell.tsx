"use client";
// ============================================================
// OverlayShell — NVIDIA-styled container with Tauri integration
// ============================================================

import { useEffect, useCallback } from "react";
import { X } from "lucide-react";
import { useUIStore, useBackendStore, useUISettingsStore } from "@/lib/store";
import { connectWebSocket, disconnectWebSocket } from "@/lib/ws";
import { fetchStatus, fetchFiles } from "@/lib/api";
import { useClickThrough, useHideOverlay } from "@/lib/tauri";
import type { PanelId } from "@/lib/types";
import Dock from "@/components/Dock";
import CopilotPanel from "@/components/CopilotPanel";
import GraphPanel from "@/components/GraphPanel";
import FilesPanel from "@/components/FilesPanel";
import AgentsPanel from "@/components/AgentsPanel";
import SettingsPanel from "@/components/SettingsPanel";
import DigestPanel from "@/components/DigestPanel";
import BottomHUD from "@/components/BottomHUD";

const PANEL_COMPONENTS: Record<string, React.ElementType> = {
  agents: AgentsPanel,
  copilot: CopilotPanel,
  files: FilesPanel,
  graph: GraphPanel,
  settings: SettingsPanel,
  digest: DigestPanel,
};

const PANEL_SIDE: Record<string, "left" | "right" | "center"> = {
  agents: "left",
  files: "left",
  copilot: "right",
  graph: "center",
  settings: "right",
  digest: "right",
};

export default function OverlayShell() {
  const { activePanel, setActivePanel, hideAllPanels } = useUIStore();
  const { enableCursor, disableCursor } = useClickThrough();
  const hideOverlay = useHideOverlay();
  const { overlayOpacity, enableBlur, enableAnimations, animSpeed } = useUISettingsStore();

  // Connect WebSocket + poll backend status on mount
  useEffect(() => {
    connectWebSocket();

    // Poll backend status
    const pollStatus = async () => {
      try {
        const status = await fetchStatus();
        useBackendStore.getState().setConnected(true);
        useBackendStore.getState().setPointCount(status.points_in_qdrant);
        useBackendStore.getState().setWatchedDirs(status.watched_directories || []);
      } catch {
        useBackendStore.getState().setConnected(false);
      }
    };

    pollStatus();
    const interval = setInterval(pollStatus, 10000);

    // Load file list
    fetchFiles()
      .then((files) => useBackendStore.getState().setFiles(files))
      .catch(() => {});

    return () => {
      disconnectWebSocket();
      clearInterval(interval);
    };
  }, []);

  const PANEL_ORDER: PanelId[] = ["agents", "copilot", "files", "graph", "digest", "settings"];

  // Escape hides active panel; Shift+Tab cycles panels
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (activePanel) {
          hideAllPanels();
        } else {
          hideOverlay();
        }
      }

      if (e.key === "Tab" && e.shiftKey) {
        e.preventDefault();
        const currentIdx = activePanel ? PANEL_ORDER.indexOf(activePanel) : -1;
        const nextIdx = (currentIdx + 1) % PANEL_ORDER.length;
        setActivePanel(PANEL_ORDER[nextIdx]);
      }
    },
    [activePanel, hideAllPanels, hideOverlay, setActivePanel],
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  // Click on void → hide overlay entirely
  const handleVoidClick = useCallback(
    (e: React.MouseEvent) => {
      if (e.target === e.currentTarget) {
        hideAllPanels();
        hideOverlay();
      }
    },
    [hideAllPanels, hideOverlay],
  );

  const PanelComponent = activePanel ? PANEL_COMPONENTS[activePanel] : null;
  const side = activePanel ? PANEL_SIDE[activePanel] : "left";

  return (
    <div
      className="fixed inset-0 w-screen h-screen"
      style={{ background: "transparent" }}
      onClick={handleVoidClick}
      onMouseEnter={enableCursor}
      onMouseLeave={disableCursor}
    >
      {/* Gradient accents — only visible when a panel is open */}
      {activePanel && (
        <div className="pointer-events-none fixed inset-0" style={{ opacity: overlayOpacity / 100 }}>
          <div className="absolute -left-40 -top-40 h-96 w-96 rounded-full bg-[#76b900]/10 blur-[120px]" />
          <div className="absolute -right-40 -bottom-40 h-96 w-96 rounded-full bg-cyan-500/5 blur-[120px]" />
        </div>
      )}

      {/* Center content when no panel is open */}
      {!activePanel && (
        <main className="relative flex h-screen w-screen items-center justify-center pointer-events-none">
          <div className="flex flex-col items-center gap-4 text-center">
            <div className="relative">
              <h1 className="text-5xl font-bold tracking-tight text-white">
                <span className="text-[#76b900] text-9xl">Memento</span>

              </h1>
              <div className="absolute -inset-4 -z-10 rounded-full bg-[#76b900]/5 blur-2xl" />
            </div>
            <p className="max-w-md text-sm text-gray-500">
              Press <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-gray-300">Esc</kbd>{" "}
              to hide &#x2022; <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-gray-300">Shift+Tab</kbd>{" "}
              to switch panels &#x2022; Select a panel from the dock
            </p>
          </div>
        </main>
      )}

      {/* Dock (interactive) */}
      <div onMouseEnter={enableCursor} onMouseLeave={disableCursor}>
        <Dock />
        <BottomHUD />
      </div>

      {/* Panel */}
      {activePanel && PanelComponent && (
        <div onMouseEnter={enableCursor} onMouseLeave={disableCursor}>
          {/* Backdrop — click to close */}
          <div
            className="fixed inset-0 z-[80] transition-opacity"
            style={{ backgroundColor: `rgba(0, 0, 0, ${(overlayOpacity / 100) * 0.4})` }}
            onClick={() => setActivePanel(null)}
            aria-hidden
          />

          {/* Panel card */}
          <aside
            className={`${enableAnimations ? 'panel-enter' : ''} fixed z-[90] flex flex-col
              ${side === "left" ? "left-4" : side === "center" ? "left-4 right-4" : "right-4"}
              top-20 bottom-14
              ${side === "center" ? "w-auto" : "w-full max-w-md"}
              rounded-2xl border border-white/10
              shadow-[0_0_40px_rgba(118,185,0,0.08)]
              overflow-hidden`}
            style={{
              backgroundColor: 'rgba(10, 10, 10, 0.92)',
              opacity: overlayOpacity / 100,
              backdropFilter: enableBlur ? 'blur(24px)' : 'none',
              WebkitBackdropFilter: enableBlur ? 'blur(24px)' : 'none',
              animationDuration: enableAnimations ? `${animSpeed}ms` : '0ms',
            }}
            role="dialog"
            aria-label={`${activePanel} panel`}
          >
            {/* Close button */}
            <button
              onClick={() => setActivePanel(null)}
              className="absolute right-3 top-3 z-10 rounded-lg p-1.5 text-gray-500 transition
                         hover:bg-white/10 hover:text-white cursor-pointer"
              aria-label="Close panel"
            >
              <X size={16} />
            </button>

            {/* Panel content */}
            <div className="flex-1 overflow-y-auto p-5 pt-4 scrollbar-thin">
              <PanelComponent />
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
