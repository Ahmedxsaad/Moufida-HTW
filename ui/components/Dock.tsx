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
  FileText,
} from "lucide-react";
import { useUIStore } from "@/lib/store";
import type { PanelId } from "@/lib/types";

const ITEMS: { id: PanelId; label: string; Icon: React.ElementType }[] = [
  { id: "agents", label: "Agents", Icon: Bot },
  { id: "copilot", label: "Copilot", Icon: MessageSquare },
  { id: "files", label: "Files", Icon: FolderOpen },
  { id: "graph", label: "Graph", Icon: BarChart3 },
  { id: "digest", label: "Digest", Icon: FileText },
  { id: "settings", label: "Settings", Icon: Settings },
];

export default function Dock() {
  const { activePanel, togglePanel } = useUIStore();

  return (
    <nav
      className="fixed top-4 left-1/2 z-[9999] -translate-x-1/2 flex items-center gap-1
                 rounded-2xl border border-white/10 bg-black/60 px-2 py-1.5
                 shadow-[0_0_30px_rgba(118,185,0,0.15)] backdrop-blur-xl"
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
                            ? "bg-[#76b900]/20 text-[#76b900] shadow-[0_0_12px_rgba(118,185,0,0.3)]"
                            : "text-gray-400 hover:bg-white/5 hover:text-white"
                        }`}
          >
            <Icon size={18} />
            <span className="hidden sm:inline">{label}</span>
            {active && (
              <span className="absolute bottom-0 left-1/2 h-0.5 w-6 -translate-x-1/2 rounded bg-[#76b900]" />
            )}
          </button>
        );
      })}
    </nav>
  );
}
