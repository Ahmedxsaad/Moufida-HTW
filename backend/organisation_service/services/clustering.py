"""
Clustering strategies for organising files.

Each strategy takes a list of file records (with metadata + vectors) and
returns a mapping  ``{cluster_id: [file_record, …]}``.

Strategies
----------
- **semantic_similarity** – DBSCAN on embedding vectors, or connected-
  component analysis on the similarity graph when edges are available.
- **time** – group by calendar date (year-month or year-month-day).
- **file_type** – group by modality / extension.
- **custom** – LLM-based classification into user-specified categories.
"""

import logging
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import Any

import numpy as np

from config.settings import (
    CLUSTER_MIN_SCORE,
    CLUSTER_DBSCAN_EPS,
    CLUSTER_DBSCAN_MIN_SAMPLES,
)

logger = logging.getLogger(__name__)


# ── Types ─────────────────────────────────────────────────────────────
FileRecord = dict[str, Any]
ClusterMap = dict[int, list[FileRecord]]


# ══════════════════════════════════════════════════════════════════════
#  SEMANTIC SIMILARITY (embedding-based DBSCAN)
# ══════════════════════════════════════════════════════════════════════

def cluster_by_embeddings(
    records: list[FileRecord],
    eps: float | None = None,
    min_samples: int | None = None,
) -> ClusterMap:
    """DBSCAN clustering on the cosine-distance matrix of embeddings.

    Each *record* must contain a ``"vector"`` key (list[float]).
    Records without a vector are placed into cluster -1 (noise).
    """
    from sklearn.cluster import DBSCAN
    from sklearn.preprocessing import normalize

    eps = eps or CLUSTER_DBSCAN_EPS
    min_samples = min_samples or CLUSTER_DBSCAN_MIN_SAMPLES

    # Separate records with and without vectors
    has_vec: list[tuple[int, FileRecord]] = []
    no_vec: list[FileRecord] = []
    for i, rec in enumerate(records):
        if rec.get("vector") and len(rec["vector"]) > 0:
            has_vec.append((i, rec))
        else:
            no_vec.append(rec)

    if not has_vec:
        return {-1: records}

    # Build normalised matrix
    matrix = np.array([r["vector"] for _, r in has_vec], dtype=np.float32)
    matrix = normalize(matrix, norm="l2")

    # Cosine distance = 1 - cosine_similarity
    cosine_sim = matrix @ matrix.T
    distance_matrix = 1.0 - cosine_sim
    np.fill_diagonal(distance_matrix, 0.0)
    distance_matrix = np.clip(distance_matrix, 0.0, 2.0)

    db = DBSCAN(eps=eps, min_samples=min_samples, metric="precomputed")
    labels = db.fit_predict(distance_matrix)

    clusters: ClusterMap = defaultdict(list)
    for (_, rec), label in zip(has_vec, labels):
        clusters[int(label)].append(rec)

    # Add vector-less records to noise
    if no_vec:
        clusters[-1].extend(no_vec)

    return dict(clusters)


def cluster_by_graph(
    records: list[FileRecord],
    edges: list[dict],
    min_score: float | None = None,
) -> ClusterMap:
    """Connected-component clustering using the pre-built similarity graph.

    Only edges with ``score ≥ min_score`` are considered.
    """
    import networkx as nx

    min_score = min_score or CLUSTER_MIN_SCORE

    G = nx.Graph()

    # Map qdrant_id → record
    id_to_rec: dict[int, FileRecord] = {}
    for rec in records:
        qid = rec.get("qdrant_id")
        if qid is not None:
            id_to_rec[qid] = rec
            G.add_node(qid)

    for edge in edges:
        src = edge["source_id"]
        tgt = edge["target_id"]
        score = edge.get("score", 0.0)
        if score >= min_score and src in id_to_rec and tgt in id_to_rec:
            G.add_edge(src, tgt, weight=score)

    components = list(nx.connected_components(G))

    clusters: ClusterMap = {}
    assigned: set[int] = set()
    for cid, comp in enumerate(components):
        cluster_records = [id_to_rec[qid] for qid in comp]
        clusters[cid] = cluster_records
        assigned.update(comp)

    # Isolated nodes → noise cluster
    unassigned = [rec for rec in records if rec.get("qdrant_id") not in assigned]
    if unassigned:
        clusters[-1] = unassigned

    return clusters


# ══════════════════════════════════════════════════════════════════════
#  TIME-BASED
# ══════════════════════════════════════════════════════════════════════

def cluster_by_time(records: list[FileRecord], granularity: str = "month") -> ClusterMap:
    """Group files by creation / modification timestamp.

    *granularity* can be ``"day"``, ``"month"``, or ``"year"``.
    """
    clusters: ClusterMap = defaultdict(list)
    noise_id = -1

    for rec in records:
        ts_raw = rec.get("created_at") or rec.get("ingested_at") or rec.get("timestamp")
        if not ts_raw:
            clusters[noise_id].append(rec)
            continue

        try:
            if isinstance(ts_raw, str):
                ts = datetime.fromisoformat(ts_raw)
            elif isinstance(ts_raw, (int, float)):
                ts = datetime.fromtimestamp(ts_raw)
            else:
                ts = ts_raw
        except Exception:
            clusters[noise_id].append(rec)
            continue

        if granularity == "day":
            key = ts.strftime("%Y-%m-%d")
        elif granularity == "year":
            key = ts.strftime("%Y")
        else:
            key = ts.strftime("%Y-%m")

        # Use a hash-based integer cluster id
        cid = hash(key) & 0x7FFFFFFF
        # Store the label on each record for later folder naming
        rec["_time_label"] = key
        clusters[cid].append(rec)

    return dict(clusters)


# ══════════════════════════════════════════════════════════════════════
#  FILE-TYPE BASED
# ══════════════════════════════════════════════════════════════════════

def cluster_by_file_type(records: list[FileRecord]) -> ClusterMap:
    """Group files by their ``file_type`` field (modality)."""
    clusters: ClusterMap = defaultdict(list)

    type_to_cid: dict[str, int] = {}
    next_cid = 0

    for rec in records:
        ftype = rec.get("file_type", "unknown")
        if ftype not in type_to_cid:
            type_to_cid[ftype] = next_cid
            next_cid += 1
        rec["_type_label"] = ftype
        clusters[type_to_cid[ftype]].append(rec)

    return dict(clusters)


# ══════════════════════════════════════════════════════════════════════
#  FOLDER NAME HELPERS (for non-LLM strategies)
# ══════════════════════════════════════════════════════════════════════

def default_folder_names(clusters: ClusterMap, strategy: str) -> dict[int, str]:
    """Generate simple folder names without needing the LLM.

    For *time* and *file_type* strategies the label is already on each record.
    For *semantic_similarity* we fall back to ``Cluster_<N>``.
    """
    names: dict[int, str] = {}
    for cid, recs in clusters.items():
        if cid == -1:
            names[cid] = "Uncategorised"
            continue
        if strategy == "time":
            label = recs[0].get("_time_label", str(cid))
            names[cid] = label.replace("-", "_")
        elif strategy == "file_type":
            label = recs[0].get("_type_label", str(cid))
            names[cid] = label.capitalize() + "_Files"
        else:
            names[cid] = f"Cluster_{cid}"
    return names
