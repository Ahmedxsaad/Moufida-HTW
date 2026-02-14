"use client";

export default function SettingsPanel() {
  return (
    <div className="glass-panel panel-enter fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] max-h-[500px] flex flex-col z-[900]">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-cyber-border">
        <span className="text-lg">⚙</span>
        <span className="text-sm font-semibold text-cyber-cyan neon-text">SETTINGS</span>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Backend */}
        <section>
          <h3 className="text-[10px] uppercase text-cyber-dim mb-2 tracking-wider">Backend</h3>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm text-cyber-text">API Endpoint</span>
              <span className="text-xs text-cyber-dim font-mono">127.0.0.1:8000</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-cyber-text">WebSocket</span>
              <span className="text-xs text-cyber-dim font-mono">ws://127.0.0.1:8000/events</span>
            </div>
          </div>
        </section>

        {/* Appearance */}
        <section>
          <h3 className="text-[10px] uppercase text-cyber-dim mb-2 tracking-wider">Appearance</h3>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm text-cyber-text">Panel Opacity</span>
              <input
                type="range"
                min="30"
                max="95"
                defaultValue="65"
                className="w-24 accent-[#00ffff]"
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-cyber-text">Blur Intensity</span>
              <input
                type="range"
                min="0"
                max="40"
                defaultValue="24"
                className="w-24 accent-[#00ffff]"
              />
            </div>
          </div>
        </section>

        {/* Hotkeys */}
        <section>
          <h3 className="text-[10px] uppercase text-cyber-dim mb-2 tracking-wider">Hotkeys</h3>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm text-cyber-text">Toggle Overlay</span>
              <span className="text-xs text-cyber-cyan bg-cyber-cyan/10 px-2 py-0.5 rounded">Alt+Space</span>
            </div>
          </div>
        </section>

        {/* Version */}
        <section className="pt-2 border-t border-cyber-border">
          <div className="text-[10px] text-cyber-dim text-center">
            COPP v0.1.0 · Local-first AI OS
          </div>
        </section>
      </div>
    </div>
  );
}
