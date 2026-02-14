"use client";

import { useEffect } from "react";
import { useBackendStore, useGraphStore } from "@/lib/store";
import { fetchFiles } from "@/lib/api";

export default function FilesPanel() {
  const { files, setFiles } = useBackendStore();
  const focusNode = useGraphStore((s) => s.focusNode);

  useEffect(() => {
    fetchFiles().catch(() => {});
  }, []);

  return (
    <div className="glass-panel panel-enter fixed top-16 left-4 bottom-16 w-[320px] flex flex-col z-[900]">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-cyber-border">
        <span className="text-lg">📁</span>
        <span className="text-sm font-semibold text-cyber-cyan neon-text">FILES</span>
        <div className="flex-1" />
        <span className="text-[10px] text-cyber-dim">{files.length} indexed</span>
      </div>

      {/* File list */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {files.length === 0 ? (
          <div className="flex items-center justify-center h-32 text-cyber-dim text-xs">
            No indexed files yet
          </div>
        ) : (
          files.map((file, i) => (
            <button
              key={i}
              onClick={() => focusNode(file.path)}
              className="w-full text-left px-3 py-2 rounded-lg hover:bg-cyber-cyan/8 transition-colors group cursor-pointer"
            >
              <div className="text-sm text-cyber-text group-hover:text-cyber-cyan transition-colors truncate">
                {file.name}
              </div>
              <div className="text-[10px] text-cyber-dim truncate mt-0.5">
                {file.path}
              </div>
              <div className="text-[9px] text-cyber-dim/60 mt-0.5">
                {file.indexedAt}
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
