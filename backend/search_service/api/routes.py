"""
FastAPI routes for semantic search.
"""

import logging
from typing import Optional, List
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from embeddings.manager import get_embedding_manager
from storage import qdrant, mongo
from services.agent import agent_search
from config.settings import (
    DEFAULT_SEARCH_LIMIT,
    MAX_SEARCH_LIMIT,
    DEFAULT_SCORE_THRESHOLD,
    SUPPORTED_FILE_TYPES,
)

logger = logging.getLogger(__name__)
router = APIRouter()


# ── Pydantic models ───────────────────────────────────────────────────

class SearchRequest(BaseModel):
    """Search query parameters."""
    query: str = Field(..., description="Natural language search query")
    limit: int = Field(DEFAULT_SEARCH_LIMIT, ge=1, le=MAX_SEARCH_LIMIT, description="Maximum number of results")
    file_type: Optional[str] = Field(None, description="Filter by file type (image, text, pdf, audio, etc.)")
    score_threshold: Optional[float] = Field(None, ge=0.0, le=1.0, description="Minimum cosine similarity score")
    with_explanation: bool = Field(False, description="Include XQdrant dimension explanations")


class AgentSearchRequest(BaseModel):
    """Agent-powered search with LLM reasoning."""
    query: str = Field(..., description="Natural language search query")
    limit: int = Field(DEFAULT_SEARCH_LIMIT, ge=1, le=MAX_SEARCH_LIMIT, description="Maximum number of results")
    file_type: Optional[str] = Field(None, description="Filter by file type (overrides LLM suggestions)")
    score_threshold: Optional[float] = Field(None, ge=0.0, le=1.0, description="Minimum cosine similarity score")
    explain: bool = Field(True, description="Generate LLM-powered explanations")




class AgentSearchResult(BaseModel):
    """Search result with LLM explanation."""
    qdrant_id: int
    score: float
    file_path: str
    file_type: str
    summary: Optional[str] = None
    ingested_at: Optional[str] = None
    explanation: Optional[str] = None  # LLM-generated explanation
    xqdrant_explanation: Optional[dict] = None


class SearchResult(BaseModel):
    """Single search result."""
    qdrant_id: int
    score: float
    file_path: str
    file_type: str
    summary: Optional[str] = None
    ingested_at: Optional[str] = None
    score_explanation: Optional[dict] = None


class SearchResponse(BaseModel):
    """Search response with results and metadata."""
    query: str
    results: List[SearchResult]
    count: int
    execution_time_ms: Optional[float] = None


class AgentSearchResponse(BaseModel):
    """Agent search response with LLM reasoning."""
    query: str
    reformulated_query: Optional[str] = None
    analysis: Optional[dict] = None  # Query analysis from LLM
    results: List[AgentSearchResult]
    explanation: Optional[dict] = None  # Overall explanation
    count: int
    execution_time_ms: Optional[float] = None


class StatusResponse(BaseModel):
    """Service health status."""
    status: str
    qdrant_connected: bool
    mongodb_connected: bool
    collection_exists: bool
    total_documents: int


# ══════════════════════════════════════════════════════════════════════
#  SEARCH ENDPOINTS
# ══════════════════════════════════════════════════════════════════════

@router.post("/agent/search", response_model=AgentSearchResponse)
async def search_with_agent(req: AgentSearchRequest):
    """
    Agent-powered semantic search with LLM reasoning and explainability.
    
    This endpoint uses an LLM (Qwen3) to:
    1. Analyze the query and understand user intent
    2. Extract key concepts and reformulate the query for better embedding
    3. Suggest relevant file types if not specified
    4. Generate natural language explanations for why each result matches
    5. Provide cross-modal reasoning (e.g., why images match text queries)
    6. Summarize overall search insights
    
    Example:
        POST /api/agent/search
        {
            "query": "neural networks and deep learning",
            "limit": 5,
            "explain": true
        }
        
        Returns results with:
        - Query analysis (intent, key concepts)
        - Reformulated query for better embedding
        - Per-result explanations
        - Overall insights and patterns
    """
    try:
        # Validate file type filter
        if req.file_type and req.file_type not in SUPPORTED_FILE_TYPES:
            raise HTTPException(
                400,
                f"Invalid file_type. Supported: {', '.join(SUPPORTED_FILE_TYPES)}"
            )
        
        # Call the agent search pipeline
        result = await agent_search(
            query=req.query,
            limit=req.limit,
            file_type=req.file_type,
            score_threshold=req.score_threshold,
            explain=req.explain,
        )
        
        return AgentSearchResponse(**result)
    
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Agent search failed: {e}", exc_info=True)
        raise HTTPException(500, f"Agent search error: {str(e)}")


@router.post("/search", response_model=SearchResponse)
async def search_semantic(req: SearchRequest):
    """
    Semantic search across the multimodal knowledge base.
    
    1. Embed the query text using CLIP
    2. Search Qdrant for similar vectors (images, text, PDFs, audio, etc.)
    3. Enrich results with metadata from MongoDB
    4. Return ranked results with scores
    
    Example:
        POST /api/search
        {
            "query": "neural networks and deep learning",
            "limit": 10,
            "file_type": "pdf",
            "score_threshold": 0.3
        }
    """
    import time
    start_time = time.time()
    
    try:
        # Validate file type filter
        if req.file_type and req.file_type not in SUPPORTED_FILE_TYPES:
            raise HTTPException(
                400,
                f"Invalid file_type. Supported: {', '.join(SUPPORTED_FILE_TYPES)}"
            )
        
        # 1. Embed the query
        logger.info(f"Embedding query: '{req.query[:50]}...'")
        mgr = get_embedding_manager()
        query_vector = mgr.embed_text(req.query).tolist()
        
        # 2. Build Qdrant filter
        filter_payload = None
        if req.file_type:
            filter_payload = {
                "must": [{"key": "file_type", "match": {"value": req.file_type}}]
            }
        
        # 3. Search Qdrant
        logger.info(f"Searching Qdrant (limit={req.limit}, file_type={req.file_type})")
        qdrant_results = await qdrant.search(
            vector=query_vector,
            limit=req.limit,
            with_explanation=req.with_explanation,
            score_threshold=req.score_threshold,
            filter_payload=filter_payload,
        )
        
        # 4. Enrich with MongoDB metadata
        enriched_results = []
        for r in qdrant_results:
            qdrant_id = r["id"]
            score = r.get("score", 0.0)
            
            # Get metadata from MongoDB
            meta = await mongo.get_metadata_by_qdrant_id(qdrant_id)
            
            if not meta:
                # Fallback to Qdrant payload if MongoDB metadata missing
                logger.warning(f"No MongoDB metadata for qdrant_id={qdrant_id}, using Qdrant payload")
                payload = r.get("payload", {})
                meta = {
                    "qdrant_id": qdrant_id,
                    "file_path": payload.get("file_path", "unknown"),
                    "file_type": payload.get("file_type", "unknown"),
                    "summary": payload.get("summary"),
                    "ingested_at": payload.get("ingested_at"),
                }
            
            enriched_results.append(SearchResult(
                qdrant_id=qdrant_id,
                score=round(score, 4),
                file_path=meta.get("file_path", "unknown"),
                file_type=meta.get("file_type", "unknown"),
                summary=meta.get("summary"),
                ingested_at=meta.get("ingested_at"),
                score_explanation=r.get("score_explanation") if req.with_explanation else None,
            ))
        
        execution_time = (time.time() - start_time) * 1000  # ms
        
        logger.info(f"Search completed: {len(enriched_results)} results in {execution_time:.2f}ms")
        
        return SearchResponse(
            query=req.query,
            results=enriched_results,
            count=len(enriched_results),
            execution_time_ms=round(execution_time, 2),
        )
    
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Search failed: {e}", exc_info=True)
        raise HTTPException(500, f"Search error: {str(e)}")


@router.get("/search/similar/{qdrant_id}")
async def search_similar(
    qdrant_id: int,
    limit: int = DEFAULT_SEARCH_LIMIT,
    with_explanation: bool = False
):
    """
    Find documents similar to a specific document by qdrant_id.
    
    This retrieves the vector for the given document and searches for similar items.
    Useful for "more like this" functionality.
    """
    try:
        # Get the point's vector from Qdrant
        point = await qdrant.get_point(qdrant_id)
        if not point:
            raise HTTPException(404, f"Document with qdrant_id={qdrant_id} not found")
        
        vector = point.get("vector")
        if not vector:
            raise HTTPException(500, f"No vector found for qdrant_id={qdrant_id}")
        
        # Search for similar items
        results = await qdrant.search(
            vector=vector,
            limit=limit + 1,  # +1 because the first result will be itself
            with_explanation=with_explanation,
        )
        
        # Remove the first result (the document itself)
        results = [r for r in results if r["id"] != qdrant_id][:limit]
        
        # Enrich with metadata
        enriched_results = []
        for r in results:
            meta = await mongo.get_metadata_by_qdrant_id(r["id"])
            if meta:
                enriched_results.append(SearchResult(
                    qdrant_id=r["id"],
                    score=round(r.get("score", 0.0), 4),
                    file_path=meta.get("file_path", "unknown"),
                    file_type=meta.get("file_type", "unknown"),
                    summary=meta.get("summary"),
                    ingested_at=meta.get("ingested_at"),
                    score_explanation=r.get("score_explanation") if with_explanation else None,
                ))
        
        return {
            "source_qdrant_id": qdrant_id,
            "results": enriched_results,
            "count": len(enriched_results),
        }
    
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Similar search failed for qdrant_id={qdrant_id}: {e}")
        raise HTTPException(500, f"Similar search error: {str(e)}")


# ══════════════════════════════════════════════════════════════════════
#  METADATA ENDPOINTS
# ══════════════════════════════════════════════════════════════════════

@router.get("/documents/{qdrant_id}")
async def get_document(qdrant_id: int):
    """Get detailed metadata for a specific document."""
    meta = await mongo.get_metadata_by_qdrant_id(qdrant_id)
    if not meta:
        raise HTTPException(404, f"Document with qdrant_id={qdrant_id} not found")
    
    return meta


@router.get("/documents")
async def list_documents(
    limit: int = 100,
    skip: int = 0,
    file_type: Optional[str] = None
):
    """
    List all documents with pagination.
    
    Optionally filter by file_type.
    """
    if file_type:
        if file_type not in SUPPORTED_FILE_TYPES:
            raise HTTPException(400, f"Invalid file_type: {file_type}")
        docs = await mongo.get_metadata_by_file_type(file_type, limit)
    else:
        docs = await mongo.get_all_metadata(limit, skip)
    
    return {
        "documents": docs,
        "count": len(docs),
        "limit": limit,
        "skip": skip,
    }


# ══════════════════════════════════════════════════════════════════════
#  HEALTH & STATUS
# ══════════════════════════════════════════════════════════════════════

@router.get("/status", response_model=StatusResponse)
async def get_status():
    """
    Check service health and database connections.
    """
    try:
        # Check MongoDB
        mongo_ok = await mongo.check_connection()
        
        # Check Qdrant
        qdrant_ok = await qdrant.check_collection_exists()
        
        # Count documents
        doc_count = 0
        if mongo_ok:
            doc_count = await mongo.count_metadata()
        
        status = "healthy" if (mongo_ok and qdrant_ok) else "degraded"
        
        return StatusResponse(
            status=status,
            qdrant_connected=qdrant_ok,
            mongodb_connected=mongo_ok,
            collection_exists=qdrant_ok,
            total_documents=doc_count,
        )
    
    except Exception as e:
        logger.error(f"Status check failed: {e}")
        return StatusResponse(
            status="unhealthy",
            qdrant_connected=False,
            mongodb_connected=False,
            collection_exists=False,
            total_documents=0,
        )


@router.get("/stats")
async def get_stats():
    """
    Get database statistics.
    """
    try:
        # Qdrant stats
        qdrant_count = await qdrant.count_points()
        collection_info = await qdrant.get_collection_info()
        
        # MongoDB stats
        mongo_count = await mongo.count_metadata()
        
        return {
            "qdrant": {
                "collection": collection_info.get("result", {}).get("name"),
                "points": qdrant_count,
                "vector_size": collection_info.get("result", {}).get("config", {}).get("params", {}).get("vectors", {}).get("size"),
            },
            "mongodb": {
                "database": "copp",
                "metadata_count": mongo_count,
            },
        }
    
    except Exception as e:
        logger.error(f"Failed to get stats: {e}")
        raise HTTPException(500, f"Stats error: {str(e)}")
