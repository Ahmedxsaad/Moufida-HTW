"use client";

import { useEffect, useRef, useCallback } from "react";
import Graph from "graphology";
import Sigma from "sigma";
import { useGraphStore } from "@/lib/store";
import { fetchGraph } from "@/lib/api";

const NODE_COLORS: Record<string, string> = {
  file: "#39ff14",
  note: "#00ffff",
  conversation: "#ff00ff",
  web: "#ffe600",
  agent: "#ff6a00",
};

export default function GraphPanel() {
  const containerRef = useRef<HTMLDivElement>(null);
  const sigmaRef = useRef<Sigma | null>(null);
  const graphRef = useRef<Graph | null>(null);
  const { nodes, edges, focusedNodeId, focusNode, addNode } = useGraphStore();

  // Initialize Sigma
  useEffect(() => {
    if (!containerRef.current) return;

    const graph = new Graph();
    graphRef.current = graph;

    const sigma = new Sigma(graph, containerRef.current, {
      renderLabels: true,
      labelColor: { color: "#e0e6f0" },
      labelSize: 11,
      labelFont: "JetBrains Mono, monospace",
      defaultNodeColor: "#00ffff",
      defaultEdgeColor: "rgba(0, 255, 255, 0.15)",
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
          color: NODE_COLORS[node.type] || "#00ffff",
          type: "circle",
        });
      }
    });

    // Add edges
    edges.forEach((edge) => {
      const key = `${edge.from}->${edge.to}`;
      if (graph.hasNode(edge.from) && graph.hasNode(edge.to) && !graph.hasEdge(key)) {
        graph.addEdgeWithKey(key, edge.from, edge.to, {
          weight: edge.weight,
          size: Math.max(1, edge.weight * 2),
          color: `rgba(0, 255, 255, ${Math.min(0.6, edge.weight * 0.3)})`,
        });
      }
    });

    sigmaRef.current?.refresh();
  }, [nodes, edges]);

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
        return { ...attrs, color: "rgba(80,80,120,0.3)", size: 5, zIndex: 0 };
      });

      sigma.setSetting("edgeReducer", (edge, attrs) => {
        const src = graph.source(edge);
        const tgt = graph.target(edge);
        if (neighbors.has(src) && neighbors.has(tgt)) {
          return { ...attrs, color: "rgba(0, 255, 255, 0.6)", size: 2 };
        }
        return { ...attrs, color: "rgba(40,40,60,0.1)", size: 0.5 };
      });

      // Camera focus
      const nodeAttrs = graph.getNodeAttributes(focusedNodeId);
      sigma.getCamera().animate(
        { x: nodeAttrs.x, y: nodeAttrs.y, ratio: 0.5 },
        { duration: 400 }
      );
    } else {
      sigma.setSetting("nodeReducer", null);
      sigma.setSetting("edgeReducer", null);
    }

    sigma.refresh();
  }, [focusedNodeId]);

  // Simple force-directed layout loop
  useEffect(() => {
    const graph = graphRef.current;
    if (!graph) return;

    let running = true;
    const repulsion = 500;
    const attraction = 0.01;
    const damping = 0.9;

    const velocities = new Map<string, { vx: number; vy: number }>();

    const step = () => {
      if (!running || !graph) return;
      const nodeIds = graph.nodes();
      if (nodeIds.length === 0) {
        requestAnimationFrame(step);
        return;
      }

      nodeIds.forEach((id) => {
        if (!velocities.has(id)) velocities.set(id, { vx: 0, vy: 0 });
      });

      // Repulsion between all node pairs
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
      graph.forEachEdge((_, attrs, src, tgt) => {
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
      nodeIds.forEach((id) => {
        const v = velocities.get(id)!;
        v.vx *= damping;
        v.vy *= damping;
        const attrs = graph.getNodeAttributes(id);
        graph.setNodeAttribute(id, "x", attrs.x + v.vx);
        graph.setNodeAttribute(id, "y", attrs.y + v.vy);
      });

      sigmaRef.current?.refresh();
      requestAnimationFrame(step);
    };

    requestAnimationFrame(step);
    return () => { running = false; };
  }, []);

  // Load initial graph from API
  const loadGraph = useCallback(async () => {
    try {
      const data = await fetchGraph();
      useGraphStore.getState().setNodes(data.nodes);
      useGraphStore.getState().setEdges(data.edges);
    } catch {
      // Backend not available yet — that's fine
    }
  }, []);

  useEffect(() => {
    loadGraph();
  }, [loadGraph]);

  return (
    <div className="glass-panel panel-enter fixed inset-16 z-[800] flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-cyber-border">
        <span className="text-lg">🌐</span>
        <span className="text-sm font-semibold text-cyber-cyan neon-text">KNOWLEDGE GRAPH</span>
        <div className="flex-1" />
        <div className="flex gap-2 text-[10px] text-cyber-dim">
          <span>{nodes.size} nodes</span>
          <span>{edges.length} edges</span>
        </div>
      </div>

      {/* Graph canvas */}
      <div ref={containerRef} className="flex-1 w-full" />

      {/* Focused node info */}
      {focusedNodeId && nodes.has(focusedNodeId) && (
        <div className="absolute bottom-4 left-4 glass-panel px-4 py-3 max-w-xs">
          <div className="text-xs text-cyber-dim mb-1">FOCUSED</div>
          <div className="text-sm text-cyber-cyan font-semibold">
            {nodes.get(focusedNodeId)!.label}
          </div>
          <div className="text-xs text-cyber-dim mt-1">
            {nodes.get(focusedNodeId)!.type} · {nodes.get(focusedNodeId)!.lastSeen}
          </div>
        </div>
      )}
    </div>
  );
}
