"use client";

import { useState, useRef, useEffect } from "react";
import { useCopilotStore, useGraphStore } from "@/lib/store";
import { sendCopilotMessage, fetchContext } from "@/lib/api";

export default function CopilotPanel() {
  const { messages, streamingContent, isStreaming } = useCopilotStore();
  const focusNode = useGraphStore((s) => s.focusNode);
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, streamingContent]);

  const send = async () => {
    const text = input.trim();
    if (!text || isStreaming) return;
    setInput("");
    useCopilotStore.getState().addMessage({ role: "user", content: text });

    try {
      // Fetch context before sending
      const ctx = await fetchContext().catch(() => null);
      const contextMsg = ctx
        ? { role: "system" as const, content: `Context: ${ctx.summary}` }
        : null;
      const allMsgs = [
        ...(contextMsg ? [contextMsg] : []),
        ...useCopilotStore.getState().messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
      ];
      await sendCopilotMessage(allMsgs);
    } catch {
      useCopilotStore.getState().addMessage({
        role: "assistant",
        content: "⚠ Failed to reach backend.",
      });
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  return (
    <div className="glass-panel panel-enter fixed top-16 right-4 bottom-16 w-[380px] flex flex-col z-[900]">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-cyber-border">
        <span className="text-lg">🧠</span>
        <span className="text-sm font-semibold text-cyber-cyan neon-text">COPILOT</span>
        <div className="flex-1" />
        {isStreaming && (
          <div className="w-2 h-2 rounded-full bg-cyber-green pulse-glow" />
        )}
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-3">
        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[85%] rounded-lg px-3 py-2 text-sm leading-relaxed ${
                msg.role === "user"
                  ? "bg-cyber-cyan/15 text-cyber-text"
                  : "bg-cyber-surface text-cyber-text"
              }`}
            >
              <p className="whitespace-pre-wrap break-words">{msg.content}</p>
              {msg.references && msg.references.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {msg.references.map((ref, j) => (
                    <button
                      key={j}
                      onClick={() => focusNode(ref)}
                      className="text-xs px-2 py-0.5 rounded bg-cyber-cyan/10 text-cyber-cyan hover:bg-cyber-cyan/20 transition-colors cursor-pointer"
                    >
                      🔗 {ref}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}

        {/* Streaming indicator */}
        {isStreaming && streamingContent && (
          <div className="flex justify-start">
            <div className="max-w-[85%] rounded-lg px-3 py-2 text-sm bg-cyber-surface text-cyber-text leading-relaxed">
              <p className="whitespace-pre-wrap break-words">{streamingContent}</p>
              <span className="inline-block w-1.5 h-4 bg-cyber-cyan animate-pulse ml-0.5" />
            </div>
          </div>
        )}
      </div>

      {/* Input */}
      <div className="p-3 border-t border-cyber-border">
        <div className="flex items-end gap-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask something..."
            rows={1}
            className="flex-1 bg-cyber-surface border border-cyber-border rounded-lg px-3 py-2 text-sm text-cyber-text placeholder:text-cyber-dim resize-none focus:outline-none focus:border-cyber-cyan/40 transition-colors"
          />
          <button
            onClick={send}
            disabled={isStreaming || !input.trim()}
            className="px-3 py-2 rounded-lg bg-cyber-cyan/20 text-cyber-cyan text-sm font-medium hover:bg-cyber-cyan/30 disabled:opacity-30 disabled:cursor-not-allowed transition-all cursor-pointer"
          >
            ▶
          </button>
        </div>
      </div>
    </div>
  );
}
