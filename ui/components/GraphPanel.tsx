"use client";
// ============================================================
// GraphPanel — NVIDIA-styled knowledge graph with Sigma.js
// ============================================================

import { useEffect, useRef, useCallback, useState } from "react";
import Graph from "graphology";
import Sigma from "sigma";
import forceAtlas2 from "graphology-layout-forceatlas2";
import { Network, RefreshCw, Hammer, Loader2, X } from "lucide-react";
import { useGraphStore } from "@/lib/store";
import { fetchGraph, rebuildGraph, fetchModalityColors, fetchFileDetail } from "@/lib/api";
import FilePreview from "@/components/FilePreview";

// Default NVIDIA-themed colors per modality
const DEFAULT_NODE_COLORS: Record<string, string> = {
  text: "#76b900",
  pdf: "#ef4444",
  image: "#f472b6",
  audio: "#c084fc",
  video: "#60a5fa",
  code: "#a3e635",
  html: "#06b6d4",
  webpage: "#14b8a6",
  docx: "#3b82f6",
  unknown: "#a1a1a1",
};

// Detail panel for a clicked edge
interface EdgeDetail {
  sourceLabel: string;
  targetLabel: string;
  weight: number;
  reason: string;
}

// Detail panel for a clicked node (loaded from backend)
interface NodeDetail {
  label: string;
  type: string;
  filePath: string;
  summary: string;
  contentPreview: string;
  fileSize?: number;
  createdAt?: string;
  extraMeta?: Record<string, unknown>;
}

export default function GraphPanel() {
  const containerRef = useRef<HTMLDivElement>(null);
  const sigmaRef = useRef<Sigma | null>(null);
  const graphRef = useRef<Graph | null>(null);
  const { nodes, edges, focusedNodeId, focusNode } = useGraphStore();
  const [nodeColors, setNodeColors] = useState(DEFAULT_NODE_COLORS);
  const [isRebuilding, setIsRebuilding] = useState(false);
  const [stats, setStats] = useState({ nodes: 0, edges: 0 });

  // Detail panels
  const [edgeDetail, setEdgeDetail] = useState<EdgeDetail | null>(null);
  const [nodeDetail, setNodeDetail] = useState<NodeDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Fetch modality colors from backend
  useEffect(() => {
    fetchModalityColors()
      .then((colors) => setNodeColors({ ...DEFAULT_NODE_COLORS, ...colors }))
      .catch(() => {});
  }, []);

  // Load node detail from backend when a node is focused
  useEffect(() => {
    if (!focusedNodeId) {
      setNodeDetail(null);
      return;
    }
    const node = nodes.get(focusedNodeId);
    if (!node) return;

    const qdrantId = Number(focusedNodeId);
    if (isNaN(qdrantId)) return;

    setLoadingDetail(true);
    fetchFileDetail(qdrantId)
      .then((doc: Record<string, unknown>) => {
        setNodeDetail({
          label: node.label,
          type: node.type,
          filePath: String(doc.file_path || node.filePath || ""),
          summary: String(doc.summary || node.summary || ""),
          contentPreview: String(doc.content_text || "").slice(0, 1500),
          fileSize: doc.file_size ? Number(doc.file_size) : undefined,
          createdAt: doc.created_at ? String(doc.created_at) : undefined,
          extraMeta: doc.extra_meta as Record<string, unknown> | undefined,
        });
      })
      .catch(() => {
        // Fallback to store data
        setNodeDetail({
          label: node.label,
          type: node.type,
          filePath: node.filePath || "",
          summary: node.summary || "",
          contentPreview: "",
        });
      })
      .finally(() => setLoadingDetail(false));
  }, [focusedNodeId, nodes]);

  // Initialize Sigma
  useEffect(() => {
    if (!containerRef.current) return;

    const graph = new Graph();
    graphRef.current = graph;

    const sigma = new Sigma(graph, containerRef.current, {
      renderLabels: true,
      renderEdgeLabels: false,
      enableEdgeEvents: true,
      labelColor: { color: "#e5e5e5" },
      labelSize: 11,
      labelFont: "system-ui, sans-serif",
      defaultNodeColor: "#76b900",
      defaultEdgeColor: "rgba(118, 185, 0, 0.15)",
      defaultEdgeType: "line",
      defaultNodeType: "circle",
      stagePadding: 40,
      allowInvalidContainer: true,
    });

    sigma.on("clickNode", ({ node }) => {
      setEdgeDetail(null);
      focusNode(node);
    });

    sigma.on("clickEdge", ({ edge }) => {
      const src = graph.source(edge);
      const tgt = graph.target(edge);
      const attrs = graph.getEdgeAttributes(edge);
      const srcNode = nodes.get(src);
      const tgtNode = nodes.get(tgt);
      setEdgeDetail({
        sourceLabel: srcNode?.label || src,
        targetLabel: tgtNode?.label || tgt,
        weight: attrs.weight ?? 0,
        reason: attrs.reason || attrs.label || "No explanation available",
      });
      focusNode(null);
    });

    sigma.on("clickStage", () => {
      focusNode(null);
      setEdgeDetail(null);
    });

    sigmaRef.current = sigma;

    return () => {
      sigma.kill();
      sigmaRef.current = null;
      graphRef.current = null;
    };
  }, [focusNode]);

  // Sync nodes/edges from store to graphology + run layout
  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;

    // Clear and rebuild for clean sync
    graph.clear();

    // Add nodes
    nodes.forEach((node, id) => {
      graph.addNode(id, {
        label: node.label,
        x: Math.random() * 100,
        y: Math.random() * 100,
        size: 8,
        color: node.color || nodeColors[node.type] || nodeColors.unknown,
        type: "circle",
      });
    });

    // Add edges
    edges.forEach((edge) => {
      const key = `${edge.from}->${edge.to}`;
      if (graph.hasNode(edge.from) && graph.hasNode(edge.to) && !graph.hasEdge(key)) {
        graph.addEdgeWithKey(key, edge.from, edge.to, {
          label: "",
          reason: edge.reason || "",
          weight: edge.weight,
          size: Math.max(2, edge.weight * 3),
          color: `rgba(118, 185, 0, ${Math.min(0.6, edge.weight * 0.3 + 0.1)})`,
        });
      }
    });

    // Run ForceAtlas2 synchronously — instant, no animation jitter
    if (graph.order > 0) {
      forceAtlas2.assign(graph, {
        iterations: 150,
        settings: {
          gravity: 1,
          scalingRatio: 10,
          barnesHutOptimize: graph.order > 100,
          strongGravityMode: true,
          slowDown: 5,
        },
      });
    }

    setStats({ nodes: graph.order, edges: graph.size });
    sigmaRef.current?.refresh();
  }, [nodes, edges, nodeColors]);

  // Handle focused node highlighting
  useEffect(() => {
    const sigma = sigmaRef.current;
    const graph = graphRef.current;
    if (!sigma || !graph) return;

    if (focusedNodeId && graph.hasNode(focusedNodeId)) {
      const neighbors = new Set(graph.neighbors(focusedNodeId));
      neighbors.add(focusedNodeId);

      sigma.setSetting("nodeReducer", (node, attrs) => {
        if (neighbors.has(node)) {
          return {
            ...attrs,
            size: node === focusedNodeId ? 14 : 10,
            color: node === focusedNodeId ? "#ffffff" : attrs.color,
            zIndex: 2,
          };
        }
        return { ...attrs, color: "rgba(80,80,80,0.3)", size: 5, zIndex: 0 };
      });

      sigma.setSetting("edgeReducer", (edge, attrs) => {
        const src = graph.source(edge);
        const tgt = graph.target(edge);
        if (neighbors.has(src) && neighbors.has(tgt)) {
          return { ...attrs, color: "rgba(118, 185, 0, 0.6)", size: 2 };
        }
        return { ...attrs, color: "rgba(40,40,40,0.1)", size: 0.5 };
      });
    } else {
      sigma.setSetting("nodeReducer", null);
      sigma.setSetting("edgeReducer", null);
    }

    sigma.refresh();
  }, [focusedNodeId]);

  // Load graph from backend
  const loadGraph = useCallback(async () => {
    try {
      const data = await fetchGraph();
      useGraphStore.getState().setNodes(data.nodes);
      useGraphStore.getState().setEdges(data.edges);
    } catch {
      // Backend not available yet
    }
  }, []);

  useEffect(() => {
    loadGraph();
    // Poll every 10s for new nodes from watcher auto-ingestion
    const interval = setInterval(loadGraph, 10_000);
    return () => clearInterval(interval);
  }, [loadGraph]);

  const handleRebuild = useCallback(async () => {
    setIsRebuilding(true);
    try {
      await rebuildGraph();
      await loadGraph();
    } catch {
      // ignore
    } finally {
      setIsRebuilding(false);
    }
  }, [loadGraph]);

  // Format file size for display
  const formatSize = (bytes?: number) => {
    if (!bytes) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const hasDetail = !!(edgeDetail || (focusedNodeId && nodes.has(focusedNodeId)));

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-lg font-bold text-white">
          <Network size={20} className="text-[#76b900]" />
          Knowledge Graph
        </h2>
        <div className="flex items-center gap-3">
          <div className="flex gap-2 text-[10px] text-gray-500">
            <span>{stats.nodes} nodes</span>
            <span>{stats.edges} edges</span>
          </div>
          <button
            onClick={loadGraph}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white transition cursor-pointer"
            aria-label="Refresh graph"
          >
            <RefreshCw size={14} />
          </button>
          <button
            onClick={handleRebuild}
            disabled={isRebuilding}
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-gray-400 hover:bg-white/10 hover:text-[#76b900] transition disabled:opacity-30 cursor-pointer"
          >
            {isRebuilding ? <Loader2 size={14} className="animate-spin" /> : <Hammer size={14} />}
            Rebuild
          </button>
        </div>
      </div>

      {/* Color legend */}
      <div className="flex flex-wrap gap-2 text-[9px]">
        {Object.entries(nodeColors).slice(0, 6).map(([type, color]) => (
          <div key={type} className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
            <span className="text-gray-500">{type}</span>
          </div>
        ))}
      </div>

      {/* Main area: side-by-side — detail panel (left) + graph (right, always visible) */}
      <div className="flex-1 min-h-0 flex gap-3">
        {/* Left detail panel — only shown when something is selected */}
        {hasDetail && (
          <div className="w-[320px] shrink-0 flex flex-col gap-3 overflow-y-auto scrollbar-thin">
            {/* Edge detail */}
            {edgeDetail && (
              <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-[10px] text-gray-500">EDGE DETAIL</div>
                  <button onClick={() => setEdgeDetail(null)} className="text-gray-500 hover:text-white transition cursor-pointer">
                    <X size={12} />
                  </button>
                </div>
                <div className="text-xs text-white mb-1">
                  <span className="text-[#76b900]">{edgeDetail.sourceLabel}</span>
                  <span className="text-gray-500 mx-2">→</span>
                  <span className="text-[#76b900]">{edgeDetail.targetLabel}</span>
                </div>
                <div className="text-[10px] text-gray-400 mb-2">
                  Score: {edgeDetail.weight.toFixed(4)}
                </div>
                <p className="text-xs text-gray-300 leading-relaxed whitespace-pre-wrap">
                  {edgeDetail.reason}
                </p>
              </div>
            )}

            {/* Node detail */}
            {focusedNodeId && nodes.has(focusedNodeId) && (() => {
              const focusedNode = nodes.get(focusedNodeId)!;
              const connectedEdges = edges.filter(
                (e) => e.from === focusedNodeId || e.to === focusedNodeId
              );
              return (
                <>
                  {/* Node info card */}
                  <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3">
                    <div className="flex items-center justify-between mb-1">
                      <div className="text-[10px] text-gray-500">NODE DATA</div>
                      <button onClick={() => focusNode(null)} className="text-gray-500 hover:text-white transition cursor-pointer">
                        <X size={12} />
                      </button>
                    </div>
                    <div className="text-sm text-[#76b900] font-semibold">
                      {focusedNode.label}
                    </div>
                    <div className="text-xs text-gray-400 mt-1 flex items-center gap-3">
                      <span className="inline-flex items-center gap-1">
                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: nodeColors[focusedNode.type] || nodeColors.unknown }} />
                        {focusedNode.type}
                      </span>
                      {nodeDetail?.fileSize && (
                        <span>{formatSize(nodeDetail.fileSize)}</span>
                      )}
                      {nodeDetail?.createdAt && (
                        <span>{new Date(nodeDetail.createdAt).toLocaleDateString()}</span>
                      )}
                    </div>

                    {nodeDetail?.filePath && (
                      <div className="text-[10px] text-gray-600 mt-1 font-mono truncate">
                        {nodeDetail.filePath}
                      </div>
                    )}

                    {loadingDetail && (
                      <div className="flex items-center gap-2 mt-2 text-xs text-gray-500">
                        <Loader2 size={12} className="animate-spin" />
                        Loading file data...
                      </div>
                    )}

                    {nodeDetail?.summary && (
                      <div className="mt-2">
                        <div className="text-[10px] text-gray-500 mb-1">SUMMARY</div>
                        <p className="text-xs text-gray-400 leading-relaxed">
                          {nodeDetail.summary}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* File preview card */}
                  {nodeDetail?.filePath && (
                    <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-3">
                      <div className="text-[10px] text-gray-500 mb-2">PREVIEW</div>
                      <FilePreview
                        filePath={nodeDetail.filePath}
                        fileType={focusedNode.type}
                        contentText={nodeDetail.contentPreview || undefined}
                        maxHeight={280}
                        compact
                      />
                    </div>
                  )}

                  {/* Connections */}
                  {connectedEdges.length > 0 && (
                    <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3">
                      <div className="text-[10px] text-gray-500 mb-1.5">
                        CONNECTIONS ({connectedEdges.length})
                      </div>
                      <div className="flex flex-col gap-1.5">
                        {connectedEdges.map((edge, i) => {
                          const otherId = edge.from === focusedNodeId ? edge.to : edge.from;
                          const otherNode = nodes.get(otherId);
                          return (
                            <button
                              key={i}
                              onClick={() => focusNode(otherId)}
                              className="flex items-start gap-2 rounded-lg bg-white/[0.03] px-2 py-1.5 text-left
                                         hover:bg-white/[0.08] transition cursor-pointer group"
                            >
                              <span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full"
                                style={{ backgroundColor: otherNode ? (nodeColors[otherNode.type] || nodeColors.unknown) : nodeColors.unknown }} />
                              <div className="min-w-0 flex-1">
                                <div className="text-xs text-white group-hover:text-[#76b900] transition-colors truncate">
                                  {otherNode?.label || otherId}
                                </div>
                                <div className="text-[10px] text-gray-500 truncate">
                                  score: {edge.weight.toFixed(2)}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        )}

        {/* Graph canvas — always visible */}
        <div ref={containerRef} className="flex-1 min-w-0 rounded-xl border border-white/10 bg-black/40" />
      </div>
    </div>
  );
}
