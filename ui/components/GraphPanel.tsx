"use client";
// ============================================================
// GraphPanel — Knowledge-graph visualisation (sigma.js + graphology)
// Stable layout, smooth camera, no jump on node click.
// ============================================================

import { useEffect, useRef, useCallback, useState, useMemo } from "react";
import Graph from "graphology";
import Sigma from "sigma";
import forceAtlas2 from "graphology-layout-forceatlas2";
import {
  Network,
  RefreshCw,
  Hammer,
  Loader2,
  Plus,
  Minus,
  Maximize2,
  Search,
  ChevronRight,
  Eye,
  X,
  FileText,
  FileImage,
  Music,
  Film,
  FileCode2,
  Globe,
  File,
  Link2,
  ArrowRight,
} from "lucide-react";
import type { GraphEdge } from "@/lib/types";
import { useGraphStore } from "@/lib/store";
import { fetchGraph, rebuildGraph, fetchModalityColors } from "@/lib/api";
import FileViewer from "@/components/FileViewer";

/* ── colour palette ──────────────────────────────────────────── */

const TYPE_COLORS: Record<string, string> = {
  text: "#a78bfa",
  pdf: "#ef4444",
  image: "#f472b6",
  audio: "#c084fc",
  video: "#60a5fa",
  code: "#8b5cf6",
  html: "#06b6d4",
  webpage: "#14b8a6",
  docx: "#3b82f6",
  unknown: "#a1a1a1",
};

const TYPE_ICONS: Record<string, React.ElementType> = {
  text: FileText,
  pdf: FileText,
  image: FileImage,
  audio: Music,
  video: Film,
  code: FileCode2,
  html: Globe,
  webpage: Globe,
  docx: FileText,
  unknown: File,
};

/* ════════════════════════════════════════════════════════════════ */

export default function GraphPanel() {
  /* ── refs ─────────────────────────────────────────────────── */
  const containerRef = useRef<HTMLDivElement>(null);
  const sigmaRef = useRef<Sigma | null>(null);
  const graphRef = useRef<Graph | null>(null);
  /** Prevent the data-sync effect from running layout twice for the same dataset */
  const prevDataKeyRef = useRef("");
  /** Store node positions so we can reuse them when only minWeight changes */
  const positionsRef = useRef<Map<string, { x: number; y: number }>>(new Map());

  /* ── store ────────────────────────────────────────────────── */
  const { nodes, edges, focusedNodeId, focusNode } = useGraphStore();

  /* ── local state ──────────────────────────────────────────── */
  const [nodeColors, setNodeColors] = useState(TYPE_COLORS);
  const [isRebuilding, setIsRebuilding] = useState(false);
  const [stats, setStats] = useState({ nodes: 0, edges: 0 });
  const [minWeight, setMinWeight] = useState(0.25);
  const [showLabels, setShowLabels] = useState(true);
  const [focusMode, setFocusMode] = useState(true);
  const [viewingFile, setViewingFile] = useState<{
    path: string;
    type: string;
  } | null>(null);
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [sidebarType, setSidebarType] = useState("all");
  const [selectedEdge, setSelectedEdge] = useState<GraphEdge | null>(null);

  /* ── derived lists ────────────────────────────────────────── */

  const nodeList = useMemo(() => {
    const arr = Array.from(nodes.values());
    return arr
      .filter((n) => {
        if (sidebarType !== "all" && n.type !== sidebarType) return false;
        if (sidebarSearch) {
          const q = sidebarSearch.toLowerCase();
          return (
            n.label.toLowerCase().includes(q) ||
            n.filePath?.toLowerCase().includes(q) ||
            n.summary?.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [nodes, sidebarSearch, sidebarType]);

  const availableTypes = useMemo(() => {
    const s = new Set<string>();
    nodes.forEach((n) => s.add(n.type));
    return Array.from(s).sort();
  }, [nodes]);

  const focusedNode = focusedNodeId ? nodes.get(focusedNodeId) ?? null : null;

  const connectedEdges = useMemo(
    () =>
      focusedNodeId
        ? edges.filter(
            (e) => e.from === focusedNodeId || e.to === focusedNodeId,
          )
        : [],
    [edges, focusedNodeId],
  );

  /* ── camera helpers ───────────────────────────────────────── */

  const animateCamera = useCallback(
    (
      state: { x?: number; y?: number; ratio?: number; angle?: number },
      ms = 250,
    ) => {
      sigmaRef.current?.getCamera().animate(state, { duration: ms });
    },
    [],
  );

  const zoomIn = useCallback(() => {
    const cam = sigmaRef.current?.getCamera();
    if (cam)
      animateCamera({ ratio: Math.max(0.05, cam.getState().ratio * 0.7) });
  }, [animateCamera]);

  const zoomOut = useCallback(() => {
    const cam = sigmaRef.current?.getCamera();
    if (cam)
      animateCamera({ ratio: Math.min(5, cam.getState().ratio * 1.4) });
  }, [animateCamera]);

  const resetCamera = useCallback(
    () => animateCamera({ x: 0.5, y: 0.5, ratio: 1, angle: 0 }, 350),
    [animateCamera],
  );

  /* ── fetch modality colours from backend ──────────────────── */

  useEffect(() => {
    fetchModalityColors()
      .then((c) => setNodeColors((prev) => ({ ...prev, ...c })))
      .catch(() => {});
  }, []);

  /* ── init sigma ONCE ──────────────────────────────────────── */

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const g = new Graph();
    graphRef.current = g;

    const s = new Sigma(g, el, {
      renderLabels: true,
      renderEdgeLabels: false,
      labelColor: { color: "#d4d4d4" },
      labelSize: 12,
      labelFont: "system-ui, sans-serif",
      defaultNodeColor: "#a78bfa",
      defaultEdgeColor: "rgba(168,85,247,0.12)",
      defaultEdgeType: "line",
      defaultNodeType: "circle",
      stagePadding: 50,
      allowInvalidContainer: true,
      zoomToSizeRatioFunction: () => 1,
      enableEdgeEvents: true,
    } as any);

    /* click handlers */
    s.on("clickNode", ({ node }) => {
      setSelectedEdge(null);
      focusNode(node);
    });
    s.on("clickEdge", ({ edge }) => {
      const gr = graphRef.current;
      if (!gr?.hasEdge(edge)) return;
      const src = gr.source(edge);
      const tgt = gr.target(edge);
      const attrs = gr.getEdgeAttributes(edge);
      focusNode(null);
      setSelectedEdge({
        from: src,
        to: tgt,
        weight: attrs.weight ?? 0,
        reason: attrs.label || "",
      });
    });
    s.on("clickStage", ({ event }) => {
      /*
       * Fallback edge detection: sigma's WebGL picking can miss thin edges.
       * On stage click, check if the click is close to any edge line segment
       * using viewport coordinates.
       */
      const gr = graphRef.current;
      const sig = sigmaRef.current;
      if (gr && sig && gr.size > 0) {
        const clickX = event.x;
        const clickY = event.y;
        const threshold = 10; // pixels

        let bestEdge: string | null = null;
        let bestDist = threshold;

        gr.forEachEdge((edge, _attrs, src, tgt) => {
          const srcDisplay = sig.getNodeDisplayData(src);
          const tgtDisplay = sig.getNodeDisplayData(tgt);
          if (!srcDisplay || !tgtDisplay) return;

          // Convert graph coords to viewport coords
          const p1 = sig.graphToViewport({ x: srcDisplay.x, y: srcDisplay.y });
          const p2 = sig.graphToViewport({ x: tgtDisplay.x, y: tgtDisplay.y });

          // Point-to-segment distance
          const dx = p2.x - p1.x;
          const dy = p2.y - p1.y;
          const lenSq = dx * dx + dy * dy;
          if (lenSq === 0) return;

          let t = ((clickX - p1.x) * dx + (clickY - p1.y) * dy) / lenSq;
          t = Math.max(0, Math.min(1, t));

          const projX = p1.x + t * dx;
          const projY = p1.y + t * dy;
          const dist = Math.sqrt((clickX - projX) ** 2 + (clickY - projY) ** 2);

          if (dist < bestDist) {
            bestDist = dist;
            bestEdge = edge;
          }
        });

        if (bestEdge && gr.hasEdge(bestEdge)) {
          const src = gr.source(bestEdge);
          const tgt = gr.target(bestEdge);
          const attrs = gr.getEdgeAttributes(bestEdge);
          focusNode(null);
          setSelectedEdge({
            from: src,
            to: tgt,
            weight: attrs.weight ?? 0,
            reason: attrs.label || "",
          });
          return;
        }
      }

      focusNode(null);
      setSelectedEdge(null);
    });

    /* cursor feedback on edge hover */
    s.on("enterEdge", () => {
      el.style.cursor = "pointer";
    });
    s.on("leaveEdge", () => {
      el.style.cursor = "default";
    });
    s.on("enterNode", () => {
      el.style.cursor = "pointer";
    });
    s.on("leaveNode", () => {
      el.style.cursor = "default";
    });

    sigmaRef.current = s;

    const ro = new ResizeObserver(() => s.refresh());
    ro.observe(el);

    return () => {
      ro.disconnect();
      s.kill();
      sigmaRef.current = null;
      graphRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── sync store data → graphology + layout ────────────────── */

  useEffect(() => {
    const g = graphRef.current;
    const s = sigmaRef.current;
    if (!g || !s) return;

    /*
     * Build a key from node ids + edge count + minWeight so we only
     * re-run the expensive ForceAtlas2 layout when data truly changes,
     * not just when the minWeight slider moves.
     */
    const nodeIds = Array.from(nodes.keys()).sort();
    const dataKey = nodeIds.join(",") + "|" + edges.length;
    const needsLayout = dataKey !== prevDataKeyRef.current;

    g.clear();

    /* ─ Add nodes ─ */
    nodes.forEach((node, id) => {
      // re-use cached position when we have one & data hasn't changed
      const cached = positionsRef.current.get(id);
      g.addNode(id, {
        label: node.label,
        x: cached && !needsLayout ? cached.x : 0,
        y: cached && !needsLayout ? cached.y : 0,
        size: 7,
        color: node.color || nodeColors[node.type] || nodeColors.unknown,
        type: "circle",
      });
    });

    /* ─ Add edges (respecting minWeight) ─ */
    edges
      .filter((e) => e.weight >= minWeight)
      .forEach((e) => {
        const key = `${e.from}->${e.to}`;
        if (g.hasNode(e.from) && g.hasNode(e.to) && !g.hasEdge(key)) {
          g.addEdgeWithKey(key, e.from, e.to, {
            label: e.reason || "",
            weight: e.weight,
            size: Math.max(4, e.weight * 8),
            color: `rgba(167,139,250,${Math.min(0.6, Math.max(0.18, e.weight * 0.45))})`,
          });
        }
      });

    /* ─ Size nodes by degree ─ */
    g.forEachNode((n) => {
      const deg = g.degree(n);
      g.setNodeAttribute(n, "size", Math.min(18, 5 + deg * 0.8));
    });

    /* ─ Run layout only when the underlying data changed ─ */
    if (needsLayout && g.order > 0) {
      // deterministic initial positions (circle)
      let idx = 0;
      const total = g.order;
      g.forEachNode((n) => {
        const angle = (2 * Math.PI * idx) / total;
        g.setNodeAttribute(n, "x", Math.cos(angle) * 100);
        g.setNodeAttribute(n, "y", Math.sin(angle) * 100);
        idx++;
      });

      if (g.order > 1 && forceAtlas2?.assign) {
        const settings = forceAtlas2.inferSettings(g);
        forceAtlas2.assign(g, {
          iterations: Math.min(300, 60 + g.order * 3),
          settings: {
            ...settings,
            gravity: 1.2,
            scalingRatio: 2,
            slowDown: 6,
            barnesHutOptimize: g.order > 100,
          },
        });
      }

      /* normalize positions into [0.05 .. 0.95] — sigma camera default expects ~0.5 centre */
      let minX = Infinity,
        maxX = -Infinity,
        minY = Infinity,
        maxY = -Infinity;
      g.forEachNode((_, a) => {
        if (a.x < minX) minX = a.x;
        if (a.x > maxX) maxX = a.x;
        if (a.y < minY) minY = a.y;
        if (a.y > maxY) maxY = a.y;
      });
      const spanX = maxX - minX || 1;
      const spanY = maxY - minY || 1;
      const pad = 0.08;
      g.forEachNode((n, a) => {
        const nx = pad + ((a.x - minX) / spanX) * (1 - 2 * pad);
        const ny = pad + ((a.y - minY) / spanY) * (1 - 2 * pad);
        g.setNodeAttribute(n, "x", nx);
        g.setNodeAttribute(n, "y", ny);
      });

      /* cache positions */
      const positions = new Map<string, { x: number; y: number }>();
      g.forEachNode((n, a) => positions.set(n, { x: a.x, y: a.y }));
      positionsRef.current = positions;
      prevDataKeyRef.current = dataKey;

      /* reset camera when data is new */
      s.getCamera().setState({ x: 0.5, y: 0.5, ratio: 1, angle: 0 });
    }

    setStats({ nodes: g.order, edges: g.size });
    s.refresh();
  }, [nodes, edges, minWeight, nodeColors]);

  /* ── label toggle ─────────────────────────────────────────── */

  useEffect(() => {
    const s = sigmaRef.current;
    if (!s) return;
    s.setSetting("renderLabels", showLabels);
    s.refresh();
  }, [showLabels]);

  /* ── focus-mode: highlight + smooth pan (NO zoom change) ──── */

  useEffect(() => {
    const s = sigmaRef.current;
    const g = graphRef.current;
    if (!s || !g) return;

    if (focusMode && focusedNodeId && g.hasNode(focusedNodeId)) {
      const neighbors = new Set(g.neighbors(focusedNodeId));
      neighbors.add(focusedNodeId);

      s.setSetting("nodeReducer", (node, attrs) => {
        if (node === focusedNodeId)
          return {
            ...attrs,
            size: (attrs.size ?? 7) * 1.5,
            color: "#ffffff",
            zIndex: 2,
          };
        if (neighbors.has(node)) return { ...attrs, zIndex: 1 };
        return {
          ...attrs,
          color: "rgba(80,80,80,0.22)",
          size: Math.max(3, (attrs.size ?? 7) * 0.55),
          label: null,
          zIndex: 0,
        };
      });

      s.setSetting("edgeReducer", (edge, attrs) => {
        const src = g.source(edge);
        const tgt = g.target(edge);
        if (neighbors.has(src) && neighbors.has(tgt))
          return {
            ...attrs,
            color: "rgba(196,181,253,0.8)",
            size: Math.max(3.5, (attrs.size ?? 2.5) * 1.3),
          };
        return { ...attrs, color: "rgba(32,32,42,0.05)", size: 0.5 };
      });

      /*
       * Pan to the focused node using sigma's normalized display data.
       * We do NOT touch the zoom ratio — just x,y — so the graph
       * stays at the same zoom level the user set.
       */
      const dd = s.getNodeDisplayData(focusedNodeId);
      if (dd) {
        animateCamera({ x: dd.x, y: dd.y }, 300);
      }
    } else if (selectedEdge) {
      /* highlight the selected edge and its endpoints */
      const edgeEndpoints = new Set([selectedEdge.from, selectedEdge.to]);

      s.setSetting("nodeReducer", (node, attrs) => {
        if (edgeEndpoints.has(node))
          return { ...attrs, size: (attrs.size ?? 7) * 1.3, zIndex: 2 };
        return {
          ...attrs,
          color: "rgba(80,80,80,0.22)",
          size: Math.max(3, (attrs.size ?? 7) * 0.55),
          label: null,
          zIndex: 0,
        };
      });

      s.setSetting("edgeReducer", (edge, attrs) => {
        const src = g.source(edge);
        const tgt = g.target(edge);
        if (edgeEndpoints.has(src) && edgeEndpoints.has(tgt))
          return {
            ...attrs,
            color: "rgba(250,204,21,0.9)",
            size: Math.max(5, (attrs.size ?? 4) * 1.5),
          };
        return { ...attrs, color: "rgba(32,32,42,0.05)", size: 0.5 };
      });
    } else {
      s.setSetting("nodeReducer", null);
      s.setSetting("edgeReducer", null);
    }

    s.refresh();
  }, [focusMode, focusedNodeId, selectedEdge, animateCamera]);

  /* ── data loading ─────────────────────────────────────────── */

  const loadGraph = useCallback(async () => {
    try {
      const data = await fetchGraph();
      useGraphStore.getState().setNodes(data.nodes);
      useGraphStore.getState().setEdges(data.edges);
    } catch {
      /* backend offline */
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
      /* ignore */
    } finally {
      setIsRebuilding(false);
    }
  }, [loadGraph]);

  /* ── sub-screen: file viewer ──────────────────────────────── */

  const closeFileViewer = useCallback(() => {
    setViewingFile(null);
    // sigma may need a refresh after being hidden
    setTimeout(() => sigmaRef.current?.refresh(), 60);
  }, []);

  /* ════════════════════════════════════════════════════════════ */
  /* RENDER                                                      */
  /* ════════════════════════════════════════════════════════════ */

  return (
    <div className="relative flex flex-col h-full">
      {/* File viewer layer — shown on top when a file is being viewed */}
      {viewingFile && (
        <div className="absolute inset-0 z-10 bg-[#0d0d0d]">
          <FileViewer
            filePath={viewingFile.path}
            fileType={viewingFile.type}
            onBack={closeFileViewer}
            onViewInGraph={(id) => {
              closeFileViewer();
              focusNode(id);
            }}
          />
        </div>
      )}

      {/* ── Graph UI (always mounted) ── */}
      <div className={`flex flex-col h-full gap-2 ${viewingFile ? "invisible" : ""}`}>
      {/* ── Header ── */}
      <div className="flex items-center justify-between shrink-0">
        <h2 className="flex items-center gap-2 text-lg font-bold text-white">
          <Network size={20} className="text-purple-400" />
          Knowledge Graph
        </h2>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-gray-500 tabular-nums">
            {stats.nodes} nodes · {stats.edges} edges
          </span>
          <button
            onClick={loadGraph}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white transition cursor-pointer"
            title="Refresh"
          >
            <RefreshCw size={14} />
          </button>
          <button
            onClick={handleRebuild}
            disabled={isRebuilding}
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-gray-400
                       hover:bg-white/10 hover:text-purple-300 transition disabled:opacity-30 cursor-pointer"
          >
            {isRebuilding ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Hammer size={14} />
            )}
            Rebuild
          </button>
        </div>
      </div>

      {/* ── Controls ── */}
      <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[11px] shrink-0">
        {/* zoom buttons */}
        <div className="flex items-center rounded-lg border border-white/10">
          <button
            onClick={zoomOut}
            className="p-1.5 text-gray-400 hover:bg-white/10 hover:text-white transition cursor-pointer rounded-l-lg"
            title="Zoom out"
          >
            <Minus size={13} />
          </button>
          <button
            onClick={zoomIn}
            className="p-1.5 text-gray-400 hover:bg-white/10 hover:text-white transition cursor-pointer"
            title="Zoom in"
          >
            <Plus size={13} />
          </button>
          <button
            onClick={resetCamera}
            className="p-1.5 text-gray-400 hover:bg-white/10 hover:text-white transition cursor-pointer rounded-r-lg"
            title="Reset view"
          >
            <Maximize2 size={13} />
          </button>
        </div>

        {/* edge weight slider */}
        <label className="flex items-center gap-2 flex-1 min-w-0">
          <span className="text-gray-400 whitespace-nowrap">Min weight</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={minWeight}
            onChange={(e) => setMinWeight(Number(e.target.value))}
            className="flex-1 accent-purple-400 min-w-[60px]"
          />
          <span className="w-8 text-right text-gray-400 text-[10px] tabular-nums">
            {minWeight.toFixed(2)}
          </span>
        </label>

        {/* toggles */}
        <label className="flex items-center gap-1.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showLabels}
            onChange={(e) => setShowLabels(e.target.checked)}
            className="accent-purple-400"
          />
          <span className="text-gray-400">Labels</span>
        </label>
        <label className="flex items-center gap-1.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={focusMode}
            onChange={(e) => setFocusMode(e.target.checked)}
            className="accent-purple-400"
          />
          <span className="text-gray-400">Focus</span>
        </label>
      </div>

      {/* ── Main: sidebar + graph canvas ── */}
      <div
        className="flex flex-1 gap-2 overflow-hidden"
        style={{ minHeight: 0 }}
      >
        {/* ─ LEFT SIDEBAR ─ */}
        <div className="w-56 shrink-0 flex flex-col gap-1.5 overflow-hidden">
          {/* search */}
          <div className="relative shrink-0">
            <Search
              size={12}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none"
            />
            <input
              type="text"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              placeholder="Search nodes…"
              className="w-full rounded-lg border border-white/10 bg-white/[0.04] pl-7 pr-2 py-1.5
                         text-[11px] text-white placeholder-gray-500 outline-none focus:border-purple-500/40 transition"
            />
          </div>

          {/* type pills */}
          <div className="flex flex-wrap gap-1 shrink-0">
            <button
              onClick={() => setSidebarType("all")}
              className={`rounded-md px-1.5 py-0.5 text-[9px] transition cursor-pointer border
                ${
                  sidebarType === "all"
                    ? "bg-purple-500/20 text-purple-300 border-purple-500/40"
                    : "text-gray-500 hover:text-white border-white/5"
                }`}
            >
              All
            </button>
            {availableTypes.map((t) => (
              <button
                key={t}
                onClick={() => setSidebarType(t)}
                className={`rounded-md px-1.5 py-0.5 text-[9px] transition cursor-pointer flex items-center gap-1 border
                  ${
                    sidebarType === t
                      ? "bg-purple-500/20 text-purple-300 border-purple-500/40"
                      : "text-gray-500 hover:text-white border-white/5"
                  }`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: nodeColors[t] || nodeColors.unknown,
                  }}
                />
                {t}
              </button>
            ))}
          </div>

          {/* count */}
          <div className="text-[10px] text-gray-500 px-1 shrink-0">
            {nodeList.length} / {nodes.size} nodes
          </div>

          {/* scrollable list */}
          <div className="flex-1 overflow-y-auto space-y-0.5 scrollbar-thin pr-0.5">
            {nodeList.length === 0 && (
              <div className="text-[10px] text-gray-600 text-center py-6">
                No nodes found
              </div>
            )}
            {nodeList.map((node) => {
              const active = focusedNodeId === node.id;
              const Icon = TYPE_ICONS[node.type] || TYPE_ICONS.unknown;
              return (
                <button
                  key={node.id}
                  onClick={() => focusNode(active ? null : node.id)}
                  className={`w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-left transition cursor-pointer group
                    ${
                      active
                        ? "bg-purple-500/20 border border-purple-500/40"
                        : "hover:bg-white/[0.06] border border-transparent"
                    }`}
                >
                  <Icon
                    size={13}
                    className={`shrink-0 ${
                      active
                        ? "text-purple-400"
                        : "text-gray-500 group-hover:text-gray-300"
                    }`}
                  />
                  <span
                    className={`flex-1 text-[11px] truncate ${
                      active
                        ? "text-purple-300"
                        : "text-gray-300 group-hover:text-white"
                    }`}
                  >
                    {node.label}
                  </span>
                  <ChevronRight
                    size={10}
                    className={
                      active
                        ? "text-purple-400"
                        : "text-gray-600 opacity-0 group-hover:opacity-100 transition-opacity"
                    }
                  />
                </button>
              );
            })}
          </div>

          {/* ─ selected-edge detail ─ */}
          {selectedEdge && !focusedNode && (() => {
            const srcNode = nodes.get(selectedEdge.from);
            const tgtNode = nodes.get(selectedEdge.to);
            const SrcIcon = TYPE_ICONS[srcNode?.type || "unknown"] || TYPE_ICONS.unknown;
            const TgtIcon = TYPE_ICONS[tgtNode?.type || "unknown"] || TYPE_ICONS.unknown;
            return (
              <div className="shrink-0 rounded-xl border border-white/10 bg-white/5 p-2.5 max-h-[280px] overflow-y-auto scrollbar-thin">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[9px] text-gray-500 uppercase tracking-wider flex items-center gap-1">
                    <Link2 size={9} /> Edge
                  </span>
                  <button
                    onClick={() => setSelectedEdge(null)}
                    className="text-gray-600 hover:text-white cursor-pointer"
                  >
                    <X size={10} />
                  </button>
                </div>

                {/* source → target */}
                <div className="flex items-center gap-1.5 mt-1">
                  <button
                    onClick={() => { setSelectedEdge(null); focusNode(selectedEdge.from); }}
                    className="flex items-center gap-1 min-w-0 flex-1 rounded-md bg-white/[0.04] px-1.5 py-1
                               hover:bg-white/[0.08] transition cursor-pointer"
                  >
                    <SrcIcon size={11} className="shrink-0 text-gray-400" />
                    <span className="text-[10px] text-purple-300 truncate">{srcNode?.label || selectedEdge.from}</span>
                  </button>
                  <ArrowRight size={10} className="shrink-0 text-gray-600" />
                  <button
                    onClick={() => { setSelectedEdge(null); focusNode(selectedEdge.to); }}
                    className="flex items-center gap-1 min-w-0 flex-1 rounded-md bg-white/[0.04] px-1.5 py-1
                               hover:bg-white/[0.08] transition cursor-pointer"
                  >
                    <TgtIcon size={11} className="shrink-0 text-gray-400" />
                    <span className="text-[10px] text-purple-300 truncate">{tgtNode?.label || selectedEdge.to}</span>
                  </button>
                </div>

                {/* weight */}
                <div className="mt-2 flex items-center gap-2">
                  <span className="text-[9px] text-gray-500 uppercase">Weight</span>
                  <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-purple-400/70 transition-all"
                      style={{ width: `${Math.round(selectedEdge.weight * 100)}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-gray-400 tabular-nums">{selectedEdge.weight.toFixed(3)}</span>
                </div>

                {/* reason */}
                {selectedEdge.reason && (
                  <div className="mt-2 border-t border-white/10 pt-2">
                    <div className="text-[9px] text-gray-500 uppercase mb-1">Reason</div>
                    <p className="text-[11px] text-gray-300 leading-relaxed whitespace-pre-wrap">
                      {selectedEdge.reason}
                    </p>
                  </div>
                )}

                {/* view source / target files */}
                <div className="mt-2 flex gap-1.5">
                  {srcNode?.filePath && (
                    <button
                      onClick={() => setViewingFile({ path: srcNode.filePath!, type: srcNode.type || "unknown" })}
                      className="flex-1 flex items-center justify-center gap-1 rounded-lg border border-purple-400/20
                                 bg-purple-500/10 px-1.5 py-1 text-[10px] text-purple-300 hover:bg-purple-500/20 transition cursor-pointer"
                    >
                      <Eye size={9} /> Source
                    </button>
                  )}
                  {tgtNode?.filePath && (
                    <button
                      onClick={() => setViewingFile({ path: tgtNode.filePath!, type: tgtNode.type || "unknown" })}
                      className="flex-1 flex items-center justify-center gap-1 rounded-lg border border-purple-400/20
                                 bg-purple-500/10 px-1.5 py-1 text-[10px] text-purple-300 hover:bg-purple-500/20 transition cursor-pointer"
                    >
                      <Eye size={9} /> Target
                    </button>
                  )}
                </div>
              </div>
            );
          })()}

          {/* ─ selected-node detail ─ */}
          {focusedNode && (
            <div className="shrink-0 rounded-xl border border-white/10 bg-white/5 p-2.5 max-h-[240px] overflow-y-auto scrollbar-thin">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[9px] text-gray-500 uppercase tracking-wider">
                  Selected
                </span>
                <button
                  onClick={() => focusNode(null)}
                  className="text-gray-600 hover:text-white cursor-pointer"
                >
                  <X size={10} />
                </button>
              </div>

              <div className="text-xs text-purple-400 font-semibold truncate">
                {focusedNode.label}
              </div>
              <div className="text-[10px] text-gray-500 mt-0.5 flex items-center gap-1">
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor:
                      nodeColors[focusedNode.type] || nodeColors.unknown,
                  }}
                />
                {focusedNode.type}
              </div>

              {focusedNode.summary && (
                <p className="text-[10px] text-gray-400 mt-1.5 leading-relaxed line-clamp-3">
                  {focusedNode.summary}
                </p>
              )}

              {focusedNode.filePath && (
                <button
                  onClick={() =>
                    setViewingFile({
                      path: focusedNode.filePath!,
                      type: focusedNode.type || "unknown",
                    })
                  }
                  className="mt-2 w-full flex items-center justify-center gap-1.5 rounded-lg border border-purple-400/30
                             bg-purple-500/10 px-2 py-1.5 text-[11px] text-purple-300 transition hover:bg-purple-500/20 cursor-pointer"
                >
                  <Eye size={11} /> View File
                </button>
              )}

              {/* connections */}
              {connectedEdges.length > 0 && (
                <div className="mt-2 border-t border-white/10 pt-1.5">
                  <div className="text-[9px] text-gray-500 mb-1">
                    CONNECTIONS ({connectedEdges.length})
                  </div>
                  <div className="flex flex-col gap-0.5">
                    {connectedEdges.slice(0, 8).map((edge, i) => {
                      const otherId =
                        edge.from === focusedNodeId ? edge.to : edge.from;
                      const other = nodes.get(otherId);
                      return (
                        <button
                          key={i}
                          onClick={() => focusNode(otherId)}
                          className="flex items-center gap-1.5 rounded-md bg-white/[0.03] px-1.5 py-1
                                     text-left hover:bg-white/[0.08] transition cursor-pointer"
                        >
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{
                              backgroundColor: other
                                ? nodeColors[other.type] || nodeColors.unknown
                                : nodeColors.unknown,
                            }}
                          />
                          <span className="text-[10px] text-gray-300 truncate flex-1">
                            {other?.label || otherId}
                          </span>
                          <span className="text-[9px] text-gray-600 tabular-nums">
                            {edge.weight.toFixed(2)}
                          </span>
                        </button>
                      );
                    })}
                    {connectedEdges.length > 8 && (
                      <span className="text-[9px] text-gray-600 pl-1">
                        +{connectedEdges.length - 8} more
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ─ GRAPH CANVAS ─ */}
        <div
          className="flex-1 relative rounded-xl border border-white/10 bg-black/40 overflow-hidden"
          style={{ minHeight: 280 }}
        >
          <div ref={containerRef} className="absolute inset-0" />

          {/* empty state */}
          {stats.nodes === 0 && (
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <Network size={48} className="text-gray-700 mb-3" />
              <p className="text-sm text-gray-500">No graph data yet</p>
              <p className="text-xs text-gray-600 mt-1">
                Add files or rebuild the graph
              </p>
            </div>
          )}
        </div>
      </div>

      {/* ── Legend ── */}
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[9px] shrink-0 px-1">
        {Object.entries(nodeColors)
          .filter(([type]) => availableTypes.includes(type))
          .map(([type, color]) => (
            <div key={type} className="flex items-center gap-1">
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: color }}
              />
              <span className="text-gray-500">{type}</span>
            </div>
          ))}
      </div>
      </div>
    </div>
  );
}
