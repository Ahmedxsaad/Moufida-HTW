"use client";
// ============================================================
// CopilotPanel — chat interface with backend search integration
// ============================================================

import React, { useState, useRef, useEffect, useCallback } from "react";
import { Send, Trash2, MessageSquare, Sparkles, Copy, Check } from "lucide-react";
import { useCopilotStore, useBackendStore } from "@/lib/store";
import { searchByText, fetchContext } from "@/lib/api";
import type { CopilotMessage } from "@/lib/types";

const STARTER_PROMPTS = [
  "Search my indexed files",
  "Find similar documents",
  "What files are indexed?",
  "Show me the knowledge graph",
];

function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export default function CopilotPanel() {
  const { messages, streamingContent, isStreaming, addMessage, clearChat } = useCopilotStore();
  const connected = useBackendStore((s) => s.connected);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, streamingContent, isTyping]);

  const sendMessage = useCallback(
    async (text: string) => {
      if (!text.trim()) return;
      const userMsg: CopilotMessage = {
        id: uid(),
        role: "user",
        content: text.trim(),
        timestamp: Date.now(),
      };
      addMessage(userMsg);
      setInput("");
      setIsTyping(true);

      try {
        // Search backend for relevant results
        const results = await searchByText(text.trim(), 5, true);
        let reply = "";

        if (results && results.length > 0) {
          reply = `🔍 **Search Results for "${text.trim()}"**\n\n`;
          results.forEach((r, i) => {
            const payload = r.payload || {};
            const filePath = String(payload.file_path || "Unknown");
            const summary = String(payload.summary || "No summary").slice(0, 150);
            const score = (r.score * 100).toFixed(1);
            reply += `**${i + 1}.** \`${filePath.split("/").pop()}\`\n`;
            reply += `   Score: ${score}% — ${summary}\n\n`;
          });
        } else {
          // Fallback: check backend context
          const ctx = await fetchContext().catch(() => null);
          reply = ctx
            ? `ℹ️ ${ctx.summary}\n\nNo results found for "${text.trim()}". Try ingesting files first using the Agents panel.`
            : `⚠️ Backend unreachable. Make sure the retrieval service is running on port 8100.`;
        }

        addMessage({
          id: uid(),
          role: "assistant",
          content: reply,
          timestamp: Date.now(),
        });
      } catch {
        addMessage({
          id: uid(),
          role: "assistant",
          content: "⚠️ Failed to reach the backend. Make sure the retrieval service is running.",
          timestamp: Date.now(),
        });
      } finally {
        setIsTyping(false);
      }
    },
    [addMessage],
  );

  const copyMessage = useCallback((msg: CopilotMessage) => {
    navigator.clipboard.writeText(msg.content);
    setCopiedId(msg.id || null);
    setTimeout(() => setCopiedId(null), 2000);
  }, []);

  return (
    <div className="flex h-full flex-col bg-gradient-to-b from-transparent to-purple-950/5">
      {/* Header with elegant styling */}
      <div className="flex items-center justify-between pb-4 border-b border-purple-500/10">
        <h2 className="flex items-center gap-3 text-xl font-semibold tracking-tight text-white">
          <div className="p-2 rounded-xl bg-purple-500/10 border border-purple-400/20">
            <Sparkles size={20} className="text-purple-400" />
          </div>
          AI Copilot
        </h2>
        <div className="flex items-center gap-3">
          {!connected && (
            <span className="px-2 py-1 rounded-lg bg-red-500/10 border border-red-400/20 text-[10px] text-red-400 font-medium">offline</span>
          )}
          {messages.length > 0 && (
            <button
              onClick={clearChat}
              className="rounded-xl p-2 text-gray-400 transition-all duration-200 hover:bg-red-500/10 hover:text-red-400 border border-transparent hover:border-red-400/20 cursor-pointer"
              aria-label="Clear chat"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto pr-2 py-4 scrollbar-thin">
        {messages.length === 0 && !isTyping && (
          <div className="flex flex-col items-center gap-6 py-12 text-center">
            <div className="p-4 rounded-2xl bg-purple-500/10 border border-purple-400/20">
              <MessageSquare size={48} className="text-purple-400" />
            </div>
            <div>
              <p className="text-base font-medium text-gray-300 mb-2">Start a conversation</p>
              <p className="text-sm text-gray-500">Choose a prompt or ask anything</p>
            </div>
            <div className="flex flex-wrap justify-center gap-2 mt-2">
              {STARTER_PROMPTS.map((p) => (
                <button
                  key={p}
                  onClick={() => sendMessage(p)}
                  className="rounded-xl border border-purple-400/20 bg-purple-500/5 px-4 py-2 text-xs text-gray-300
                             transition-all duration-200 hover:border-purple-400/40 hover:bg-purple-500/10 hover:text-purple-300 cursor-pointer
                             hover:scale-105"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id || msg.timestamp}
            className={`group flex flex-col gap-2 ${msg.role === "user" ? "items-end" : "items-start"}`}
          >
            <div
                className={`relative max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-lg
                ${
                  msg.role === "user"
                      ? "border border-purple-400/30 bg-gradient-to-br from-purple-500/20 to-purple-600/10 text-white backdrop-blur-sm"
                      : "border border-white/10 bg-gradient-to-br from-white/[0.08] to-white/[0.04] text-gray-100 backdrop-blur-sm"
                  }`}
            >
              <span className="whitespace-pre-wrap">{msg.content}</span>
              {msg.role === "assistant" && (
                <button
                  onClick={() => copyMessage(msg)}
                  className="absolute -right-2 -top-2 rounded-lg bg-black/90 p-1.5 opacity-0 transition-all duration-200
                             group-hover:opacity-100 hover:scale-110 cursor-pointer border border-purple-400/20"
                  aria-label="Copy message"
                >
                  {copiedId === msg.id ? (
                    <Check size={12} className="text-purple-400" />
                  ) : (
                    <Copy size={12} className="text-gray-400" />
                  )}
                </button>
              )}
            </div>
            {msg.timestamp && (
              <span className="px-2 text-[10px] text-gray-600 font-medium">
                {new Date(msg.timestamp).toLocaleTimeString()}
              </span>
            )}
          </div>
        ))}

        {/* Streaming indicator */}
        {isStreaming && streamingContent && (
          <div className="flex justify-start">
            <div className="max-w-[85%] rounded-2xl px-4 py-3 text-sm border border-purple-400/20 bg-gradient-to-br from-white/[0.08] to-white/[0.04] text-gray-100 leading-relaxed shadow-lg backdrop-blur-sm">
              <span className="whitespace-pre-wrap">{streamingContent}</span>
              <span className="inline-block w-1.5 h-4 bg-purple-400 animate-pulse ml-1" />
            </div>
          </div>
        )}

        {isTyping && !streamingContent && (
          <div className="flex items-center gap-3 px-2 py-1 text-xs text-gray-400">
            <span className="flex gap-1.5">
              <span className="h-2 w-2 animate-bounce rounded-full bg-purple-400" style={{ animationDelay: "0ms" }} />
              <span className="h-2 w-2 animate-bounce rounded-full bg-purple-400" style={{ animationDelay: "150ms" }} />
              <span className="h-2 w-2 animate-bounce rounded-full bg-purple-400" style={{ animationDelay: "300ms" }} />
            </span>
            <span className="font-medium">Thinking…</span>
          </div>
        )}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="mt-4 pt-4 border-t border-purple-500/10"
      >
        <div className="flex items-center gap-3">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about your files…"
            className="flex-1 rounded-xl border border-purple-400/20 bg-white/[0.05] px-4 py-3 text-sm text-white
                       placeholder-gray-500 outline-none transition-all duration-200 focus:border-purple-400/50 focus:bg-white/[0.08]
                       backdrop-blur-sm shadow-inner"
          />
          <button
            type="submit"
            disabled={!input.trim() || isTyping}
            className="rounded-xl border border-purple-500/40 bg-gradient-to-br from-purple-500 to-purple-600 p-3 text-white 
                       transition-all duration-200 hover:from-purple-600 hover:to-purple-700 hover:scale-105 hover:shadow-lg hover:shadow-purple-500/25
                       disabled:opacity-30 disabled:hover:scale-100 cursor-pointer"
            aria-label="Send message"
          >
            <Send size={18} />
          </button>
        </div>
      </form>
    </div>
  );
}
