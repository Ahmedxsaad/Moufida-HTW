"use client";
// ============================================================
// GraphPanel — NVIDIA-styled knowledge graph with Sigma.js
// ============================================================

import { useEffect, useRef, useCallback, useState } from "react";
import Graph from "graphology";
import Sigma from "sigma";
import { Network, RefreshCw, Hammer, Loader2 } from "lucide-react";
import { useGraphStore } from "@/lib/store";
import { fetchGraph, rebuildGraph, fetchModalityColors } from "@/lib/api";

// Default NVIDIA-themed colors per modality
const DEFAULT_NODE_COLORS: Record<string, string> = {
  text: "#76b900",   // nvidia green
  pdf: "#ef4444",    // red
  image: "#f472b6",  // pink
  audio: "#c084fc",  // purple
  video: "#60a5fa",  // blue
  code: "#a3e635",   // lime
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

  // Fetch modality colors from backend
  useEffect(() => {
    fetchModalityColors()
      .then((colors) => setNodeColors({ ...DEFAULT_NODE_COLORS, ...colors }))
      .catch(() => {});
  }, []);

  // Initialize Sigma
  useEffect(() => {
    if (!containerRef.current) return;

    const graph = new Graph();
    graphRef.current = graph;

    const sigma = new Sigma(graph, containerRef.current, {
      renderLabels: true,
      renderEdgeLabels: true,
      labelColor: { color: "#e5e5e5" },
      edgeLabelColor: { color: "#888888" },
      labelSize: 11,
      edgeLabelSize: 9,
      labelFont: "system-ui, sans-serif",
      defaultNodeColor: "#76b900",
      defaultEdgeColor: "rgba(118, 185, 0, 0.15)",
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

    // Add/update nodes
    nodes.forEach((node, id) => {
      if (!graph.hasNode(id)) {
        graph.addNode(id, {
          label: node.label,
          x: Math.random() * 800 - 400,
          y: Math.random() * 600 - 300,
          size: 8,
          color: node.color || nodeColors[node.type] || nodeColors.unknown,
          type: "circle",
        });
      }
    });

    // Add edges
    edges.forEach((edge) => {
      const key = `${edge.from}->${edge.to}`;
      if (graph.hasNode(edge.from) && graph.hasNode(edge.to) && !graph.hasEdge(key)) {
        graph.addEdgeWithKey(key, edge.from, edge.to, {
          label: edge.reason || "",
          weight: edge.weight,
          size: Math.max(1, edge.weight * 2),
          color: `rgba(118, 185, 0, ${Math.min(0.6, edge.weight * 0.3)})`,
        });
      }
    });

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
  }, [focusedNodeId]);

  // Simple force-directed layout loop (converges and stops)
  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;

    let running = true;
    const repulsion = 500;
    const attraction = 0.01;
    const damping = 0.85;
    const minVelocity = 0.1;
    const maxIterations = 300;
    let iteration = 0;

    const velocities = new Map<string, { vx: number; vy: number }>();

    const step = () => {
      if (!running || !graph) return;
      const nodeIds = graph.nodes();
      if (nodeIds.length === 0 || iteration >= maxIterations) return;

      iteration++;

      nodeIds.forEach((id) => {
        if (!velocities.has(id)) velocities.set(id, { vx: 0, vy: 0 });
      });

      // Repulsion between all pairs
      for (let i = 0; i < nodeIds.length; i++) {
        for (let j = i + 1; j < nodeIds.length; j++) {
          const a = graph.getNodeAttributes(nodeIds[i]);
          const b = graph.getNodeAttributes(nodeIds[j]);
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          const force = repulsion / (dist * dist);
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          velocities.get(nodeIds[i])!.vx += fx;
          velocities.get(nodeIds[i])!.vy += fy;
          velocities.get(nodeIds[j])!.vx -= fx;
          velocities.get(nodeIds[j])!.vy -= fy;
        }
      }

      // Attraction along edges
      graph.forEachEdge((_edge, _attrs, src, tgt) => {
        const a = graph.getNodeAttributes(src);
        const b = graph.getNodeAttributes(tgt);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const force = dist * attraction;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        velocities.get(src)!.vx += fx;
        velocities.get(src)!.vy += fy;
        velocities.get(tgt)!.vx -= fx;
        velocities.get(tgt)!.vy -= fy;
      });

      // Apply velocities
      let totalMovement = 0;
      nodeIds.forEach((id) => {
        const v = velocities.get(id)!;
        v.vx *= damping;
        v.vy *= damping;
        totalMovement += Math.abs(v.vx) + Math.abs(v.vy);
        const attrs = graph.getNodeAttributes(id);
        graph.setNodeAttribute(id, "x", attrs.x + v.vx);
        graph.setNodeAttribute(id, "y", attrs.y + v.vy);
      });

      sigmaRef.current?.refresh();

      // Stop when converged or max iterations reached
      const avgMovement = totalMovement / nodeIds.length;
      if (avgMovement > minVelocity && iteration < maxIterations) {
        requestAnimationFrame(step);
      }
    };

    requestAnimationFrame(step);
    return () => {
      running = false;
    };
  }, []);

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
            <div className="text-sm text-[#76b900] font-semibold">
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
                          <div className="text-xs text-white group-hover:text-[#76b900] transition-colors truncate">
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
