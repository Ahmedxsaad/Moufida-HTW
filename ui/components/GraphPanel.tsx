"use client";
// ============================================================
// GraphPanel — NVIDIA-styled knowledge graph with Sigma.js
// ============================================================

import { useEffect, useRef, useCallback, useState } from "react";
import Graph from "graphology";
import Sigma from "sigma";
import forceAtlas2 from "graphology-layout-forceatlas2";
import { Network, RefreshCw, Hammer, Loader2, Plus, Minus, LocateFixed } from "lucide-react";
import { useGraphStore } from "@/lib/store";
import { fetchGraph, rebuildGraph, fetchModalityColors } from "@/lib/api";

// Default purple-themed colors per modality
const DEFAULT_NODE_COLORS: Record<string, string> = {
  text: "#a78bfa",   // purple-400
  pdf: "#ef4444",    // red
  image: "#f472b6",  // pink
  audio: "#c084fc",  // purple
  video: "#60a5fa",  // blue
  code: "#8b5cf6",   // violet
  html: "#06b6d4",   // cyan
  webpage: "#14b8a6", // teal
  docx: "#3b82f6",   // blue
  unknown: "#a1a1a1", // gray
};

export default function GraphPanel() {
  const containerRef = useRef<HTMLDivElement>(null);
  const sigmaRef = useRef<Sigma | null>(null);
  const graphRef = useRef<Graph | null>(null);
  const { nodes, edges, focusedNodeId, focusNode } = useGraphStore();  const [nodeColors, setNodeColors] = useState(DEFAULT_NODE_COLORS);
  const [isRebuilding, setIsRebuilding] = useState(false);
  const [stats, setStats] = useState({ nodes: 0, edges: 0 });
  const [minEdgeWeight, setMinEdgeWeight] = useState(0.25);
  const [showLabels, setShowLabels] = useState(true);
  const [focusMode, setFocusMode] = useState(true);

  const zoomIn = useCallback(() => {
    const sigma = sigmaRef.current;
    if (!sigma) return;
    const camera = sigma.getCamera();
    camera.animate({ ratio: Math.max(0.08, camera.getState().ratio * 0.8) }, { duration: 200 });
  }, []);

  const zoomOut = useCallback(() => {
    const sigma = sigmaRef.current;
    if (!sigma) return;
    const camera = sigma.getCamera();
    camera.animate({ ratio: Math.min(4, camera.getState().ratio * 1.25) }, { duration: 200 });
  }, []);

  const fitGraph = useCallback(() => {
    const sigma = sigmaRef.current;
    const graph = graphRef.current;
    if (!sigma || !graph || graph.order === 0) return;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    graph.forEachNode((node) => {
      const attrs = graph.getNodeAttributes(node);
      minX = Math.min(minX, attrs.x);
      maxX = Math.max(maxX, attrs.x);
      minY = Math.min(minY, attrs.y);
      maxY = Math.max(maxY, attrs.y);
    });

    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const width = Math.max(maxX - minX, 1);
    const height = Math.max(maxY - minY, 1);
    const targetRatio = Math.min(2.2, Math.max(0.12, Math.max(width, height) / 220));

    sigma.getCamera().animate({ x: centerX, y: centerY, ratio: targetRatio }, { duration: 350 });
  }, []);

  // Fetch modality colors from backend
  useEffect(() => {
    fetchModalityColors()
      .then((colors) => setNodeColors({ ...DEFAULT_NODE_COLORS, ...colors }))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const sigma = sigmaRef.current;
    if (!sigma) return;
    sigma.setSetting("renderLabels", showLabels);
    sigma.refresh();
  }, [showLabels]);

  // Initialize Sigma
  useEffect(() => {
    if (!containerRef.current) return;

    const graph = new Graph();
    graphRef.current = graph;

    const sigma = new Sigma(graph, containerRef.current, {
      renderLabels: true,
      renderEdgeLabels: false,
      labelColor: { color: "#e5e5e5" },
      edgeLabelColor: { color: "#888888" },
      labelSize: 12,
      edgeLabelSize: 9,
      labelFont: "system-ui, sans-serif",
      defaultNodeColor: "#a78bfa",
      defaultEdgeColor: "rgba(168, 85, 247, 0.12)",
      defaultEdgeType: "line",
      defaultNodeType: "circle",
      stagePadding: 40,
      allowInvalidContainer: true,
    });

    sigma.on("clickNode", ({ node }) => {
      focusNode(node);
    });

    sigma.on("clickStage", () => {
      focusNode(null);
    });

    sigmaRef.current = sigma;

    return () => {
      sigma.kill();
      sigmaRef.current = null;
      graphRef.current = null;
    };
  }, [focusNode]);

  // Sync nodes from store to graphology
  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;

    graph.clear();

    // Add/update nodes
    nodes.forEach((node, id) => {
      graph.addNode(id, {
        label: node.label,
        x: Math.random() * 500 - 250,
        y: Math.random() * 360 - 180,
        size: 7,
        color: node.color || nodeColors[node.type] || nodeColors.unknown,
        type: "circle",
      });
    });

    // Add edges
    edges
      .filter((edge) => edge.weight >= minEdgeWeight)
      .forEach((edge) => {
      const key = `${edge.from}->${edge.to}`;
      if (graph.hasNode(edge.from) && graph.hasNode(edge.to) && !graph.hasEdge(key)) {
        graph.addEdgeWithKey(key, edge.from, edge.to, {
          label: edge.reason || "",
          weight: edge.weight,
          size: Math.max(0.6, edge.weight * 1.4),
          color: `rgba(167, 139, 250, ${Math.min(0.38, Math.max(0.12, edge.weight * 0.28))})`,
        });
      }
    });

    graph.forEachNode((node) => {
      const degree = graph.degree(node);
      graph.setNodeAttribute(node, "size", Math.min(16, 5.8 + degree * 0.9));
    });

    if (graph.order > 2 && forceAtlas2?.assign) {
      const settings = forceAtlas2.inferSettings(graph);
      forceAtlas2.assign(graph, {
        iterations: Math.min(200, 50 + graph.order * 3),
        settings: {
          ...settings,
          gravity: 0.3,
          scalingRatio: 8,
          slowDown: 2,
        },
      });
    }

    setStats({ nodes: graph.order, edges: graph.size });
    sigmaRef.current?.refresh();
    fitGraph();
  }, [fitGraph, minEdgeWeight, nodes, edges, nodeColors]);

  // Handle focused node highlighting
  useEffect(() => {
    const sigma = sigmaRef.current;
    const graph = graphRef.current;
    if (!sigma || !graph) return;

    if (focusMode && focusedNodeId && graph.hasNode(focusedNodeId)) {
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
          return { ...attrs, color: "rgba(196, 181, 253, 0.9)", size: 2.2 };
        }
        return { ...attrs, color: "rgba(32,32,42,0.1)", size: 0.4 };
      });

      // Camera focus
      const nodeAttrs = graph.getNodeAttributes(focusedNodeId);
      sigma.getCamera().animate(
        { x: nodeAttrs.x, y: nodeAttrs.y, ratio: 0.5 },
        { duration: 400 },
      );
    } else {
      sigma.setSetting("nodeReducer", null);
      sigma.setSetting("edgeReducer", null);
    }

    sigma.refresh();
  }, [focusMode, focusedNodeId]);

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

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-lg font-bold text-white">
          <Network size={20} className="text-purple-400" />
          Knowledge Graph
        </h2>
        <div className="flex items-center gap-3">
          <div className="flex gap-2 text-[10px] text-gray-500">
            <span>{stats.nodes} nodes</span>
            <span>{stats.edges} edges</span>
          </div>
          <div className="flex items-center rounded-lg border border-white/10 bg-white/[0.04]">
            <button
              onClick={zoomOut}
              className="rounded-l-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white transition cursor-pointer"
              aria-label="Zoom out"
            >
              <Minus size={13} />
            </button>
            <button
              onClick={zoomIn}
              className="p-1.5 text-gray-400 hover:bg-white/10 hover:text-white transition cursor-pointer"
              aria-label="Zoom in"
            >
              <Plus size={13} />
            </button>
            <button
              onClick={fitGraph}
              className="rounded-r-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white transition cursor-pointer"
              aria-label="Fit graph"
            >
              <LocateFixed size={13} />
            </button>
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
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-gray-400 hover:bg-white/10 hover:text-purple-300 transition disabled:opacity-30 cursor-pointer"
          >
            {isRebuilding ? <Loader2 size={14} className="animate-spin" /> : <Hammer size={14} />}
            Rebuild
          </button>
        </div>
      </div>

      {/* Color legend */}
      <div className="flex flex-wrap gap-2 text-[9px]">
        {Object.entries(nodeColors).slice(0, 8).map(([type, color]) => (
          <div key={type} className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
            <span className="text-gray-500">{type}</span>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-[11px] text-gray-300 md:grid-cols-3">
        <label className="flex items-center gap-2">
          <span className="text-gray-400">Edge Threshold</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={minEdgeWeight}
            onChange={(e) => setMinEdgeWeight(Number(e.target.value))}
            className="flex-1 accent-purple-400"
          />
          <span className="w-10 text-right text-gray-400">{minEdgeWeight.toFixed(2)}</span>
        </label>

        <label className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1.5">
          <span className="text-gray-400">Show Labels</span>
          <input
            type="checkbox"
            checked={showLabels}
            onChange={(e) => setShowLabels(e.target.checked)}
            className="accent-purple-400"
          />
        </label>

        <label className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1.5">
          <span className="text-gray-400">Focus Mode</span>
          <input
            type="checkbox"
            checked={focusMode}
            onChange={(e) => setFocusMode(e.target.checked)}
            className="accent-purple-400"
          />
        </label>
      </div>

      {/* Graph canvas */}
      <div ref={containerRef} className="flex-1 w-full rounded-xl border border-white/10 bg-black/40 min-h-[300px]" />

      {/* Focused node info + connected edges */}
      {focusedNodeId && nodes.has(focusedNodeId) && (() => {
        const focusedNode = nodes.get(focusedNodeId)!;
        const connectedEdges = edges.filter(
          (e) => e.from === focusedNodeId || e.to === focusedNodeId
        );
        return (
          <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 max-h-[220px] overflow-y-auto scrollbar-thin">
            <div className="text-[10px] text-gray-500 mb-1">FOCUSED NODE</div>
            <div className="text-sm text-purple-400 font-semibold">
              {focusedNode.label}
            </div>
            <div className="text-xs text-gray-400 mt-1">
              <span className="inline-flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: nodeColors[focusedNode.type] || nodeColors.unknown }} />
                {focusedNode.type}
              </span>
            </div>
            {focusedNode.summary && (
              <p className="text-xs text-gray-500 mt-2 leading-relaxed">
                {focusedNode.summary}
              </p>
            )}

            {connectedEdges.length > 0 && (
              <div className="mt-3 border-t border-white/10 pt-2">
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
                          <div className="text-xs text-white group-hover:text-purple-300 transition-colors truncate">
                            {otherNode?.label || otherId}
                          </div>
                          <div className="text-[10px] text-gray-500 truncate">
                            {edge.reason}
                            <span className="ml-1 text-gray-600">
                              (score: {edge.weight.toFixed(2)})
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}
