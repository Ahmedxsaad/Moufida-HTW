"use client";
// ============================================================
// OverlayShell — NVIDIA-styled container with Tauri integration
// ============================================================

import { useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import { X } from "lucide-react";
import { useUIStore, useBackendStore, useUISettingsStore } from "@/lib/store";
import { connectWebSocket, disconnectWebSocket } from "@/lib/ws";
import { fetchStatus, fetchFiles } from "@/lib/api";
import { useClickThrough, useHideOverlay } from "@/lib/tauri";
import type { PanelId } from "@/lib/types";
import Dock from "@/components/Dock";
import CopilotPanel from "@/components/CopilotPanel";
const GraphPanel = dynamic(() => import("@/components/GraphPanel"), { ssr: false });
import FilesPanel from "@/components/FilesPanel";
import AgentsPanel from "@/components/AgentsPanel";
import SettingsPanel from "@/components/SettingsPanel";
import DigestPanel from "@/components/DigestPanel";
import InsightsPanel from "@/components/InsightsPanel";
import SearchPanel from "@/components/SearchPanel";
import OrganisePanel from "@/components/OrganisePanel";
import BottomHUD from "@/components/BottomHUD";

const PANEL_COMPONENTS: Record<string, React.ElementType> = {
  agents: AgentsPanel,
  copilot: CopilotPanel,
  search: SearchPanel,
  files: FilesPanel,
  organise: OrganisePanel,
  graph: GraphPanel,
  settings: SettingsPanel,
  digest: DigestPanel,
  insights: InsightsPanel,
};

const PANEL_SIDE: Record<string, "left" | "right" | "center"> = {
  agents: "left",
  files: "left",
  search: "left",
  organise: "left",
  copilot: "right",
  graph: "center",
  settings: "right",
  digest: "right",
  insights: "right",
};

const PANEL_ORDER: PanelId[] = ["agents", "copilot", "search", "files", "organise", "graph", "insights", "settings"];

export default function OverlayShell() {
  const { activePanel, setActivePanel, hideAllPanels } = useUIStore();
  const { overlayOpacity, animSpeed, enableBlur, enableAnimations } = useUISettingsStore();
  const { enableCursor, disableCursor } = useClickThrough();
  const hideOverlay = useHideOverlay();

  useEffect(() => {
    connectWebSocket();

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

    fetchFiles()
      .then((files) => useBackendStore.getState().setFiles(files))
      .catch(() => {});

    return () => {
      disconnectWebSocket();
      clearInterval(interval);
    };
  }, []);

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
      {activePanel && (
        <div className="pointer-events-none fixed inset-0" style={{ opacity: overlayOpacity / 100 }}>
          <div className="absolute -left-40 -top-40 h-96 w-96 rounded-full bg-[#76b900]/10 blur-[120px]" />
          <div className="absolute -right-40 -bottom-40 h-96 w-96 rounded-full bg-cyan-500/5 blur-[120px]" />
        </div>
      )}

      {!activePanel && (
        <main className="relative flex h-screen w-screen items-center justify-center pointer-events-none">
          <div className="absolute inset-0 opacity-20">
            <div
              className="h-full w-full"
              style={{
                backgroundImage:
                  "linear-gradient(rgba(139,92,246,0.02) 1px, transparent 1px), linear-gradient(90deg, rgba(139,92,246,0.02) 1px, transparent 1px)",
                backgroundSize: "60px 60px",
              }}
            />
          </div>

          <div className="absolute top-1/4 left-1/4 w-[28rem] h-[28rem] rounded-full bg-purple-600/[0.08] blur-[120px] glow-pulse pointer-events-none" />
          <div
            className="absolute bottom-1/3 right-1/4 w-96 h-96 rounded-full bg-violet-500/[0.06] blur-[100px] glow-pulse pointer-events-none"
            style={{ animationDelay: "1s" }}
          />

          <div className="flex flex-col items-center gap-7 text-center relative z-10">
            <div className="badge float-animation">
              <div className="w-2 h-2 rounded-full bg-purple-400 animate-pulse" />
              AI Desktop Overlay
            </div>

            <div className="relative">
              <h1
                className="text-8xl md:text-9xl font-bold tracking-tight"
                style={{
                  background: "linear-gradient(135deg, #ffffff 0%, #f3e8ff 25%, #e9d5ff 50%, #d8b4fe 75%, #c084fc 100%)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                  backgroundClip: "text",
                  filter: "drop-shadow(0 0 60px rgba(168, 85, 247, 0.6))",
                  letterSpacing: "-0.04em",
                }}
              >
                Moufida
              </h1>
              <div
                className="absolute inset-0 -z-10 blur-2xl opacity-60"
                style={{
                  background: "radial-gradient(circle, rgba(139,92,246,0.4) 0%, transparent 70%)",
                }}
              />
            </div>

            <p className="max-w-2xl text-sm leading-relaxed text-gray-300 font-medium">
              Press{" "}
              <kbd className="px-3 py-1.5 rounded-lg bg-white/[0.08] backdrop-blur-md border border-purple-400/20 font-mono text-xs text-purple-300 shadow-lg">
                Esc
              </kbd>{" "}
              to hide &#x2022;{" "}
              <kbd className="px-3 py-1.5 rounded-lg bg-white/[0.08] backdrop-blur-md border border-purple-400/20 font-mono text-xs text-purple-300 shadow-lg">
                Shift+Tab
              </kbd>{" "}
              to switch panels &#x2022; Select a panel from the dock
            </p>
          </div>
        </main>
      )}

      <div onMouseEnter={enableCursor} onMouseLeave={disableCursor}>
        <Dock />
        <BottomHUD />
      </div>

      {activePanel && PanelComponent && (
        <div onMouseEnter={enableCursor} onMouseLeave={disableCursor}>
          <div
            className="fixed inset-0 z-[80] transition-all duration-300"
            style={{
              background: `rgba(8, 9, 13, ${(overlayOpacity / 100) * 0.18})`,
              backdropFilter: enableBlur ? "blur(2px)" : "none",
              WebkitBackdropFilter: enableBlur ? "blur(2px)" : "none",
              transitionDuration: `${animSpeed}ms`,
            }}
            onClick={() => setActivePanel(null)}
            aria-hidden
          />

          <aside
            className={`${enableAnimations ? "panel-enter" : ""} fixed z-[90] flex flex-col
              ${side === "left" ? "left-4" : side === "center" ? "left-4 right-4" : "right-4"}
              top-20 bottom-14
              ${side === "center" ? "w-auto" : "w-full max-w-md"}
              terminal-panel rounded-2xl
              shadow-[0_32px_72px_rgba(0,0,0,0.5),0_0_0_1px_rgba(139,92,246,0.1)_inset]
              overflow-hidden`}
            role="dialog"
            aria-label={`${activePanel} panel`}
            style={{
              background: `rgba(8, 9, 13, ${Math.max(0.08, overlayOpacity / 100)})`,
              backdropFilter: enableBlur ? "blur(16px)" : "none",
              WebkitBackdropFilter: enableBlur ? "blur(16px)" : "none",
              transitionDuration: `${animSpeed}ms`,
            }}
          >
            <button
              onClick={() => setActivePanel(null)}
              className="absolute right-3 top-3 z-10 rounded-xl p-2 text-gray-400 transition-all duration-200
                         hover:bg-purple-500/10 hover:text-purple-300 hover:backdrop-blur-sm cursor-pointer
                         border border-transparent hover:border-purple-500/20"
              aria-label="Close panel"
            >
              <X size={16} />
            </button>

            <div className="flex-1 overflow-y-auto p-5 pt-4 scrollbar-thin">
              <PanelComponent />
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
