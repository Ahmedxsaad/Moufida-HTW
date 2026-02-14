"use client";

import { useRef, useState, useCallback, useEffect } from "react";
import { useUIStore } from "@/lib/store";
import type { PanelId } from "@/lib/types";

const dockItems: { id: PanelId; icon: string; label: string }[] = [
  { id: "copilot", icon: "🧠", label: "Copilot" },
  { id: "graph", icon: "🌐", label: "Graph" },
  { id: "files", icon: "📁", label: "Files" },
  { id: "agents", icon: "🤖", label: "Agents" },
  { id: "settings", icon: "⚙", label: "Settings" },
];

export default function Dock() {
  const { visiblePanels, togglePanel, dockPosition, setDockPosition } = useUIStore();
  const dragRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const offset = useRef({ x: 0, y: 0 });

  const onMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if ((e.target as HTMLElement).closest("button")) return;
      setDragging(true);
      offset.current = {
        x: e.clientX - dockPosition.x,
        y: e.clientY - dockPosition.y,
      };
    },
    [dockPosition]
  );

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent) => {
      setDockPosition({
        x: e.clientX - offset.current.x,
        y: e.clientY - offset.current.y,
      });
    };
    const onUp = () => setDragging(false);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [dragging, setDockPosition]);

  return (
    <div
      ref={dragRef}
      onMouseDown={onMouseDown}
      className="glass-panel neon-glow fixed z-[9999] flex items-center gap-1 px-2 py-1.5 cursor-grab select-none"
      style={{
        left: dockPosition.x,
        top: dockPosition.y,
      }}
    >
      <div className="w-3 h-3 mr-1 flex flex-col justify-center gap-[2px] opacity-40">
        <div className="w-full h-[1.5px] bg-cyber-cyan rounded" />
        <div className="w-full h-[1.5px] bg-cyber-cyan rounded" />
        <div className="w-full h-[1.5px] bg-cyber-cyan rounded" />
      </div>
      {dockItems.map((item) => {
        const active = visiblePanels.has(item.id);
        return (
          <button
            key={item.id}
            onClick={() => togglePanel(item.id)}
            title={item.label}
            className={`
              relative flex items-center justify-center w-9 h-9 rounded-lg
              transition-all duration-200 cursor-pointer
              hover:bg-cyber-cyan/10
              ${active ? "bg-cyber-cyan/15 neon-glow" : ""}
            `}
          >
            <span className="text-lg">{item.icon}</span>
            {active && (
              <div className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-cyber-cyan" />
            )}
          </button>
        );
      })}
    </div>
  );
}
