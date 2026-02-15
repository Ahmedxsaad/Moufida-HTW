"use client";
// ============================================================
// CopilotPanel — chat interface with backend search integration
// ============================================================

import React, { useState, useRef, useEffect, useCallback } from "react";
import { Send, Square, Trash2, MessageSquare, Sparkles, Copy, Check, Plus, Mic, MicOff, Volume2, VolumeX, Loader2 } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useCopilotStore, useBackendStore, useUISettingsStore } from "@/lib/store";
import {
  searchByText,
  fetchContext,
  streamWithHostedLLM,
  generateWithHostedLLM,
  fetchConversation,
  appendConversationMessage,
  clearConversation,
  listConversations,
  createConversation,
  renameConversation,
  copilotSTT,
  copilotTTS,
  copilotChat,
} from "@/lib/api";
import type { CopilotMessage, SearchResult, ChatConversationSummary } from "@/lib/types";

const STARTER_PROMPTS = [
  "Search my indexed files",
  "Find similar documents",
  "What files are indexed?",
  "Show me the knowledge graph",
];

function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timeout")), timeoutMs);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((error) => {
        clearTimeout(timer);
        reject(error);
      });
  });
}

function buildRagPrompt(userQuery: string, results: SearchResult[]): string {
  if (!results.length) return userQuery;

  const context = results
    .slice(0, 5)
    .map((result, index) => {
      const payload = result.payload || {};
      const filePath = String(payload.file_path || "Unknown");
      const fileType = String(payload.file_type || "unknown");
      const summary = String(payload.summary || "No summary").trim();
      const preview = String(payload.content_preview || "").trim();
      const score = (result.score * 100).toFixed(1);

      return [
        `Source ${index + 1}`,
        `- File: ${filePath}`,
        `- Type: ${fileType}`,
        `- Similarity: ${score}%`,
        `- Summary: ${summary}`,
        preview ? `- Preview: ${preview}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");

  return [
    "You are COPP assistant in a local-first AI file workspace.",
    "Answer using the retrieved file context below when relevant.",
    "If context is insufficient, say what is missing.",
    "When using context, mention source file names in your answer.",
    "",
    "Retrieved Context:",
    context,
    "",
    `User Question: ${userQuery}`,
  ].join("\n");
}

function normalizeText(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1);
}

function rankRelevantResults(results: SearchResult[], userQuery: string): SearchResult[] {
  const queryTokens = new Set(normalizeText(userQuery));
  const totalQueryTokens = Math.max(queryTokens.size, 1);

  const scored = results
    .map((result) => {
      const payload = result.payload || {};
      const filePath = String(payload.file_path || "");
      const fileName = filePath.split("/").pop() || "";
      const summary = String(payload.summary || "");
      const preview = String(payload.content_preview || "");
      const corpusTokens = new Set(normalizeText(`${fileName} ${summary} ${preview}`));

      let overlapCount = 0;
      queryTokens.forEach((token) => {
        if (corpusTokens.has(token)) overlapCount += 1;
      });

      const lexicalScore = overlapCount / totalQueryTokens;
      const vectorScore = Math.max(0, Math.min(1, result.score || 0));
      const blendedScore = vectorScore * 0.7 + lexicalScore * 0.3;

      return {
        result,
        lexicalScore,
        blendedScore,
      };
    })
    .sort((a, b) => b.blendedScore - a.blendedScore);

  const filtered = scored.filter(({ lexicalScore, blendedScore }) => {
    if (queryTokens.size <= 2) {
      return blendedScore >= 0.42;
    }
    return blendedScore >= 0.35 || lexicalScore >= 0.3;
  });

  return filtered.map((entry) => entry.result).slice(0, 5);
}

function buildSearchFallbackReply(query: string, rankedResults: SearchResult[]): string {
  if (!rankedResults.length) {
    return [
      `I couldn't find strongly relevant files for "${query}".`,
      "Try adding one or two extra keywords so I can target better matches.",
    ].join("\n\n");
  }

  let reply = `🔍 **Most Relevant Results for "${query}"**\n\n`;
  rankedResults.forEach((result, index) => {
    const payload = result.payload || {};
    const filePath = String(payload.file_path || "Unknown");
    const summary = String(payload.summary || "No summary").slice(0, 170);
    const score = (result.score * 100).toFixed(1);
    reply += `**${index + 1}.** \`${filePath.split("/").pop()}\`\n`;
    reply += `   Similarity: ${score}% — ${summary}\n\n`;
  });
  return reply;
}

export default function CopilotPanel() {
  const {
    messages,
    streamingContent,
    isStreaming,
    setMessages,
    addMessage,
    clearChat,
    appendToken,
    startStreaming,
    finishStreaming,
    cancelStreaming,
  } = useCopilotStore();
  const connected = useBackendStore((s) => s.connected);
  const { llmBaseUrl, llmModel } = useUISettingsStore();
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<ChatConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState("overlay-default");
  const [conversationTitle, setConversationTitle] = useState("COPP Overlay");
  const scrollRef = useRef<HTMLDivElement>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const userCancelledRef = useRef(false);
  const bootstrapDoneRef = useRef(false);

  // ── Voice state ──────────────────────────────────────────────
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);

  const refreshConversations = useCallback(async () => {
    const list = await listConversations(100);
    setConversations(list);
    return list;
  }, []);

  const createNewConversation = useCallback(async () => {
    const newId = `conv-${Date.now().toString(36)}`;
    await createConversation(newId, "New Chat");
    await refreshConversations();
    setActiveConversationId(newId);
    setConversationTitle("New Chat");
    setMessages([]);
  }, [refreshConversations, setMessages]);

  const persistMessage = useCallback(
    async (message: CopilotMessage) => {
      try {
        await appendConversationMessage(activeConversationId, message, conversationTitle || "COPP Overlay");
      } catch {
        // keep UI responsive even if persistence temporarily fails
      }
    },
    [activeConversationId, conversationTitle],
  );

  useEffect(() => {
    if (bootstrapDoneRef.current) return;
    bootstrapDoneRef.current = true;

    let mounted = true;
    refreshConversations()
      .then(async (existing) => {
        if (!mounted) return;

        let nextConversationId = activeConversationId;
        if (!existing.length) {
          await createConversation("overlay-default", "COPP Overlay");
          const seeded = await refreshConversations();
          nextConversationId = seeded[0]?.conversation_id || "overlay-default";
        } else if (!existing.some((item) => item.conversation_id === activeConversationId)) {
          nextConversationId = existing[0]?.conversation_id || "overlay-default";
        }

        setActiveConversationId(nextConversationId);
        const conversation = await fetchConversation(nextConversationId, 300);
        if (!mounted) return;
        setMessages(conversation.messages || []);
        setConversationTitle(conversation.title || "COPP Overlay");
      })
      .catch(() => {
        if (!mounted) return;
        setMessages([]);
      });

    return () => {
      mounted = false;
    };
  }, [activeConversationId, refreshConversations, setMessages]);

  useEffect(() => {
    let mounted = true;
    fetchConversation(activeConversationId, 300)
      .then((conversation) => {
        if (!mounted) return;
        setMessages(conversation.messages || []);
        setConversationTitle(conversation.title || "COPP Overlay");
      })
      .catch(() => {
        if (!mounted) return;
        setMessages([]);
      });
    return () => {
      mounted = false;
    };
  }, [activeConversationId, setMessages]);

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
      await persistMessage(userMsg);
      setInput("");
      setIsTyping(true);

      let ragResults: SearchResult[] = [];

      try {
        ragResults = await withTimeout(searchByText(text.trim(), 5, true), 4500);
      } catch {
        ragResults = [];
      }

      const relevantResults = rankRelevantResults(ragResults, text.trim());

      const llmPrompt = buildRagPrompt(text.trim(), relevantResults);
      userCancelledRef.current = false;

      try {
        try {
          const abortController = new AbortController();
          streamAbortRef.current = abortController;
          startStreaming();
          await streamWithHostedLLM(llmPrompt, {
            baseUrl: llmBaseUrl,
            model: llmModel,
            onToken: appendToken,
            timeoutMs: 60000,
            signal: abortController.signal,
          });
          streamAbortRef.current = null;
          if (userCancelledRef.current) {
            userCancelledRef.current = false;
            return;
          }
          const finalContent = useCopilotStore.getState().streamingContent;
          finishStreaming();
          if (finalContent.trim()) {
            await persistMessage({
              id: uid(),
              role: "assistant",
              content: finalContent,
              timestamp: Date.now(),
            });
          }
        } catch {
          streamAbortRef.current = null;
          if (userCancelledRef.current) {
            userCancelledRef.current = false;
            return;
          }

          try {
            const nonStreamReply = await generateWithHostedLLM(llmPrompt, {
              baseUrl: llmBaseUrl,
              model: llmModel,
              timeoutMs: 60000,
            });

            if (nonStreamReply.trim()) {
              cancelStreaming();
              const assistantMsg: CopilotMessage = {
                id: uid(),
                role: "assistant",
                content: nonStreamReply,
                timestamp: Date.now(),
              };
              addMessage(assistantMsg);
              await persistMessage(assistantMsg);
              return;
            }
          } catch {
            // proceed to retrieval fallback
          }

          cancelStreaming();
          let reply = "";

          let results: SearchResult[] = [];
          if (relevantResults.length) {
            results = relevantResults;
          } else {
            try {
              const retry = await withTimeout(searchByText(text.trim(), 5, true), 4500);
              results = rankRelevantResults(retry, text.trim());
            } catch {
              results = [];
            }
          }

          if (results && results.length > 0) {
            reply = buildSearchFallbackReply(text.trim(), results);
          } else {
            let ctx: { nodes: unknown[]; summary: string } | null = null;
            try {
              ctx = await fetchContext();
            } catch {
              ctx = null;
            }
            reply = ctx
              ? `ℹ️ ${ctx.summary}\n\nNo results found for "${text.trim()}". Try ingesting files first using the Agents panel.`
              : "⚠️ Both hosted LLM and retrieval backend are unreachable.";
          }

          addMessage({
            id: uid(),
            role: "assistant",
            content: reply,
            timestamp: Date.now(),
          });
          await persistMessage({
            id: uid(),
            role: "assistant",
            content: reply,
            timestamp: Date.now(),
          });
        }
      } catch {
        cancelStreaming();
        addMessage({
          id: uid(),
          role: "assistant",
          content: "⚠️ Failed to reach the backend. Make sure the retrieval service is running.",
          timestamp: Date.now(),
        });
        await persistMessage({
          id: uid(),
          role: "assistant",
          content: "⚠️ Failed to reach the backend. Make sure the retrieval service is running.",
          timestamp: Date.now(),
        });
      } finally {
        setIsTyping(false);
      }
    },
    [
      addMessage,
      appendToken,
      cancelStreaming,
      finishStreaming,
      llmBaseUrl,
      llmModel,
      persistMessage,
      startStreaming,
    ],
  );

  const copyMessage = useCallback((msg: CopilotMessage) => {
    navigator.clipboard.writeText(msg.content);
    setCopiedId(msg.id || null);
    setTimeout(() => setCopiedId(null), 2000);
  }, []);

  const stopStreaming = useCallback(() => {
    userCancelledRef.current = true;
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    cancelStreaming();
    setIsTyping(false);
  }, [cancelStreaming]);

  const handleClearChat = useCallback(async () => {
    clearChat();
    try {
      await clearConversation(activeConversationId);
      await refreshConversations();
    } catch {
      // keep local clear behavior even if backend is temporarily unreachable
    }
  }, [activeConversationId, clearChat, refreshConversations]);

  const handleRenameConversation = useCallback(async () => {
    const title = conversationTitle.trim();
    if (!title) return;
    try {
      await renameConversation(activeConversationId, title);
      await refreshConversations();
    } catch {
      // ignore temporary rename errors to keep typing smooth
    }
  }, [activeConversationId, conversationTitle, refreshConversations]);

  // ── Voice: speak assistant reply via TTS ─────────────────────
  const speakText = useCallback(async (text: string) => {
    if (!ttsEnabled) return;
    // Stop any playing audio
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current = null;
    }
    setIsSpeaking(true);
    setVoiceError(null);
    try {
      const audioBlob = await copilotTTS(text);
      const url = URL.createObjectURL(audioBlob);
      const audio = new Audio(url);
      ttsAudioRef.current = audio;
      audio.onended = () => {
        setIsSpeaking(false);
        URL.revokeObjectURL(url);
        ttsAudioRef.current = null;
      };
      audio.onerror = () => {
        setIsSpeaking(false);
        URL.revokeObjectURL(url);
        ttsAudioRef.current = null;
      };
      await audio.play();
    } catch (e) {
      setIsSpeaking(false);
      setVoiceError("TTS unavailable — is the copilot service running?");
      setTimeout(() => setVoiceError(null), 4000);
    }
  }, [ttsEnabled]);

  const stopSpeaking = useCallback(() => {
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current = null;
    }
    setIsSpeaking(false);
  }, []);

  // ── Voice: record → STT → send → TTS ────────────────────────
  const startRecording = useCallback(async () => {
    setVoiceError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : "audio/webm",
      });
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        // Stop all tracks to release the mic
        stream.getTracks().forEach((t) => t.stop());

        const audioBlob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        if (audioBlob.size < 100) {
          setVoiceError("Recording too short");
          setTimeout(() => setVoiceError(null), 3000);
          return;
        }

        // Transcribe
        setIsTranscribing(true);
        try {
          const transcribedText = await copilotSTT(audioBlob);
          setIsTranscribing(false);

          if (!transcribedText.trim()) {
            setVoiceError("Could not understand speech");
            setTimeout(() => setVoiceError(null), 3000);
            return;
          }

          // Send the transcribed message through the normal chat flow
          // and then TTS the response
          const userMsg: CopilotMessage = {
            id: uid(),
            role: "user",
            content: transcribedText.trim(),
            timestamp: Date.now(),
          };
          addMessage(userMsg);
          await persistMessage(userMsg);
          setIsTyping(true);

          // Use the copilot service LLM chat for voice (simpler, no RAG needed)
          try {
            const history = messages.slice(-10).map((m) => ({
              role: m.role,
              content: m.content,
            }));
            const reply = await copilotChat(transcribedText.trim(), history);

            if (reply.trim()) {
              const assistantMsg: CopilotMessage = {
                id: uid(),
                role: "assistant",
                content: reply,
                timestamp: Date.now(),
              };
              addMessage(assistantMsg);
              await persistMessage(assistantMsg);

              // Speak the reply
              await speakText(reply);
            }
          } catch {
            // Fall back to the existing RAG pipeline
            await sendMessage(transcribedText.trim());
          }
        } catch (e) {
          setIsTranscribing(false);
          setVoiceError("STT failed — is the copilot service running?");
          setTimeout(() => setVoiceError(null), 4000);
        } finally {
          setIsTyping(false);
        }
      };

      mediaRecorderRef.current = mediaRecorder;
      mediaRecorder.start();
      setIsRecording(true);
    } catch (e) {
      setVoiceError("Microphone access denied");
      setTimeout(() => setVoiceError(null), 4000);
    }
  }, [addMessage, messages, persistMessage, sendMessage, speakText]);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    mediaRecorderRef.current = null;
    setIsRecording(false);
  }, []);

  const toggleRecording = useCallback(() => {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  }, [isRecording, startRecording, stopRecording]);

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
          <select
            value={activeConversationId}
            onChange={(e) => setActiveConversationId(e.target.value)}
            className="max-w-[9rem] rounded-lg border border-purple-400/20 bg-white/[0.05] px-2 py-1 text-xs text-gray-200 outline-none"
            style={{ colorScheme: "dark" }}
          >
            {conversations.map((conversation) => (
              <option key={conversation.conversation_id} value={conversation.conversation_id}>
                {conversation.title || conversation.conversation_id}
              </option>
            ))}
          </select>
          <button
            onClick={createNewConversation}
            className="rounded-xl p-2 text-gray-300 transition-all duration-200 hover:bg-purple-500/10 hover:text-purple-300 border border-transparent hover:border-purple-400/20 cursor-pointer"
            aria-label="New conversation"
          >
            <Plus size={14} />
          </button>
          {!connected && (
            <span className="px-2 py-1 rounded-lg bg-red-500/10 border border-red-400/20 text-[10px] text-red-400 font-medium">offline</span>
          )}
          {messages.length > 0 && (
            <button
              onClick={handleClearChat}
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
        <div className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2">
          <input
            value={conversationTitle}
            onChange={(e) => setConversationTitle(e.target.value)}
            onBlur={handleRenameConversation}
            className="w-full bg-transparent text-xs text-gray-300 outline-none"
            placeholder="Conversation title"
          />
        </div>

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
              <div className="max-w-none break-words text-sm leading-relaxed [&_p]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-0.5 [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-black/40 [&_pre]:p-2 [&_code]:rounded [&_code]:bg-black/30 [&_code]:px-1 [&_code]:py-0.5 [&_a]:text-purple-300 [&_a]:underline">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {msg.content}
                </ReactMarkdown>
              </div>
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
        {/* Voice error / status bar */}
        {(voiceError || isTranscribing) && (
          <div className={`mb-2 rounded-lg px-3 py-1.5 text-xs font-medium ${
            voiceError
              ? "bg-red-500/10 border border-red-400/20 text-red-400"
              : "bg-purple-500/10 border border-purple-400/20 text-purple-300"
          }`}>
            {voiceError || "Transcribing…"}
          </div>
        )}

        <div className="flex items-center gap-2">
          {/* TTS toggle */}
          <button
            type="button"
            onClick={() => {
              if (isSpeaking) stopSpeaking();
              setTtsEnabled(!ttsEnabled);
            }}
            className={`rounded-xl p-3 transition-all duration-200 border cursor-pointer ${
              ttsEnabled
                ? "border-purple-400/30 bg-purple-500/10 text-purple-300 hover:bg-purple-500/20"
                : "border-white/10 bg-white/[0.03] text-gray-500 hover:bg-white/[0.06]"
            }`}
            aria-label={ttsEnabled ? "Disable TTS" : "Enable TTS"}
            title={ttsEnabled ? "TTS on — click to mute" : "TTS off — click to enable"}
          >
            {isSpeaking ? (
              <Volume2 size={18} className="animate-pulse" />
            ) : ttsEnabled ? (
              <Volume2 size={18} />
            ) : (
              <VolumeX size={18} />
            )}
          </button>

          {/* Mic / voice input button */}
          <button
            type="button"
            onClick={toggleRecording}
            disabled={isTranscribing || isTyping}
            className={`rounded-xl p-3 transition-all duration-200 border cursor-pointer ${
              isRecording
                ? "border-red-500/50 bg-red-500/20 text-red-300 hover:bg-red-500/30 animate-pulse"
                : isTranscribing
                ? "border-yellow-500/30 bg-yellow-500/10 text-yellow-300"
                : "border-purple-400/20 bg-white/[0.05] text-gray-300 hover:border-purple-400/40 hover:bg-purple-500/10 hover:text-purple-300"
            } disabled:opacity-30 disabled:hover:scale-100`}
            aria-label={isRecording ? "Stop recording" : "Start voice input"}
            title={isRecording ? "Stop recording" : "Hold to speak"}
          >
            {isTranscribing ? (
              <Loader2 size={18} className="animate-spin" />
            ) : isRecording ? (
              <MicOff size={18} />
            ) : (
              <Mic size={18} />
            )}
          </button>

          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={isRecording ? "Recording…" : "Ask about your files…"}
            className="flex-1 rounded-xl border border-purple-400/20 bg-white/[0.05] px-4 py-3 text-sm text-white
                       placeholder-gray-500 outline-none transition-all duration-200 focus:border-purple-400/50 focus:bg-white/[0.08]
                       backdrop-blur-sm shadow-inner"
            disabled={isRecording}
          />
          {isStreaming ? (
            <button
              type="button"
              onClick={stopStreaming}
              className="rounded-xl border border-red-500/50 bg-red-500/20 p-3 text-red-300
                         transition-all duration-200 hover:bg-red-500/30 hover:scale-105 cursor-pointer"
              aria-label="Stop streaming"
            >
              <Square size={18} />
            </button>
          ) : (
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
          )}
        </div>
      </form>
    </div>
  );
}
