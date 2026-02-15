"use client";
// ============================================================
// Dock — top-center navigation bar
// ============================================================

import React from "react";
import {
  Bot,
  MessageSquare,
  FolderOpen,
  BarChart3,
  Settings,
  Lightbulb,
  Search,
  FolderTree,
} from "lucide-react";
import { useUIStore } from "@/lib/store";
import type { PanelId } from "@/lib/types";

const ITEMS: { id: PanelId; label: string; Icon: React.ElementType }[] = [
  { id: "agents", label: "Agents", Icon: Bot },
  { id: "copilot", label: "Copilot", Icon: MessageSquare },
  { id: "search", label: "Search", Icon: Search },
  { id: "files", label: "Files", Icon: FolderOpen },
  { id: "organise", label: "Organise", Icon: FolderTree },
  { id: "graph", label: "Graph", Icon: BarChart3 },
  { id: "insights", label: "Insights", Icon: Lightbulb },
  { id: "settings", label: "Settings", Icon: Settings },
];

export default function Dock() {
  const { activePanel, togglePanel } = useUIStore();

  return (
    <nav
      className="fixed top-4 left-1/2 z-[9999] -translate-x-1/2 flex items-center gap-1.5
                 luxury-panel rounded-2xl px-2.5 py-2
                 shadow-[0_12px_42px_rgba(0,0,0,0.3),0_0_0_1px_rgba(139,92,246,0.15)_inset]"
      role="navigation"
      aria-label="Overlay dock"
    >
      {ITEMS.map(({ id, label, Icon }) => {
        const active = activePanel === id;
        return (
          <button
            key={id}
            onClick={() => togglePanel(id)}
            aria-label={label}
            aria-pressed={active}
            className={`group relative flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium
                        transition-all duration-200 cursor-pointer
                        ${
                          active
                            ? "bg-purple-500/20 text-purple-100 shadow-[inset_0_0_0_1px_rgba(168,85,247,0.5)]"
                            : "text-gray-300 hover:bg-white/[0.08] hover:text-white"
                        }`}
          >
            <Icon size={18} />
            <span className="hidden sm:inline">{label}</span>
            {active && (
              <span className="absolute bottom-0 left-1/2 h-0.5 w-7 -translate-x-1/2 rounded bg-purple-400" />
            )}
          </button>
        );
      })}
    </nav>
  );
}
