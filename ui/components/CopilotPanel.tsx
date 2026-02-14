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
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center justify-between pb-3">
        <h2 className="flex items-center gap-2 text-lg font-bold text-white">
          <Sparkles size={20} className="text-[#76b900]" />
          AI Copilot
        </h2>
        <div className="flex items-center gap-2">
          {!connected && (
            <span className="text-[10px] text-red-400">offline</span>
          )}
          {messages.length > 0 && (
            <button
              onClick={clearChat}
              className="rounded-lg p-1.5 text-gray-400 transition hover:bg-white/10 hover:text-red-400 cursor-pointer"
              aria-label="Clear chat"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto pr-1 scrollbar-thin">
        {messages.length === 0 && !isTyping && (
          <div className="flex flex-col items-center gap-4 py-8 text-center">
            <MessageSquare size={40} className="text-gray-600" />
            <p className="text-sm text-gray-500">Start a conversation or pick a prompt below</p>
            <div className="flex flex-wrap justify-center gap-2">
              {STARTER_PROMPTS.map((p) => (
                <button
                  key={p}
                  onClick={() => sendMessage(p)}
                  className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-gray-300
                             transition hover:border-[#76b900]/50 hover:text-[#76b900] cursor-pointer"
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
            className={`group flex flex-col gap-1 ${msg.role === "user" ? "items-end" : "items-start"}`}
          >
            <div
              className={`relative max-w-[90%] rounded-xl px-3 py-2 text-sm leading-relaxed
                ${
                  msg.role === "user"
                    ? "bg-[#76b900]/20 text-white"
                    : "border border-white/10 bg-white/5 text-gray-200"
                }`}
            >
              <span className="whitespace-pre-wrap">{msg.content}</span>
              {msg.role === "assistant" && (
                <button
                  onClick={() => copyMessage(msg)}
                  className="absolute -right-2 -top-2 rounded-md bg-black/80 p-1 opacity-0 transition
                             group-hover:opacity-100 cursor-pointer"
                  aria-label="Copy message"
                >
                  {copiedId === msg.id ? (
                    <Check size={12} className="text-[#76b900]" />
                  ) : (
                    <Copy size={12} className="text-gray-400" />
                  )}
                </button>
              )}
            </div>
            {msg.timestamp && (
              <span className="px-1 text-[10px] text-gray-600">
                {new Date(msg.timestamp).toLocaleTimeString()}
              </span>
            )}
          </div>
        ))}

        {/* Streaming indicator */}
        {isStreaming && streamingContent && (
          <div className="flex justify-start">
            <div className="max-w-[90%] rounded-xl px-3 py-2 text-sm border border-white/10 bg-white/5 text-gray-200 leading-relaxed">
              <span className="whitespace-pre-wrap">{streamingContent}</span>
              <span className="inline-block w-1.5 h-4 bg-[#76b900] animate-pulse ml-0.5" />
            </div>
          </div>
        )}

        {isTyping && !streamingContent && (
          <div className="flex items-center gap-2 text-xs text-gray-400">
            <span className="flex gap-1">
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#76b900]" style={{ animationDelay: "0ms" }} />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#76b900]" style={{ animationDelay: "150ms" }} />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#76b900]" style={{ animationDelay: "300ms" }} />
            </span>
            Thinking…
          </div>
        )}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="mt-3 flex items-center gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about your files…"
          className="flex-1 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white
                     placeholder-gray-500 outline-none transition focus:border-[#76b900]/50"
        />
        <button
          type="submit"
          disabled={!input.trim() || isTyping}
          className="rounded-xl bg-[#76b900] p-2.5 text-black transition hover:bg-[#8ad400]
                     disabled:opacity-30 cursor-pointer"
          aria-label="Send message"
        >
          <Send size={16} />
        </button>
      </form>
    </div>
  );
}
