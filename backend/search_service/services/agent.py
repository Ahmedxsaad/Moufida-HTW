"""
Search agent with LLM-powered reasoning and explainability.

The agent:
1. Analyzes user queries to understand intent
2. Performs semantic search across modalities
3. Generates natural language explanations for why results match
4. Provides cross-modal reasoning (e.g., why an image matches text)
"""

import logging
from typing import List, Optional

from services.llm import chat_completion, parse_json_response
from embeddings.manager import get_embedding_manager
from storage import qdrant, mongo

logger = logging.getLogger(__name__)


# ══════════════════════════════════════════════════════════════════════
#  QUERY ANALYSIS
# ══════════════════════════════════════════════════════════════════════

async def analyze_query(query: str) -> dict:
    """
    Use LLM to analyze the user's search query and extract:
    - Intent (find_specific, explore_topic, compare, recommend)
    - Suggested file types (if query mentions documents, images, etc.)
    - Key concepts/entities
    - Reformulated query (for better embedding)
    
    Returns:
        {
            "intent": str,
            "suggested_file_types": List[str],
            "key_concepts": List[str],
            "reformulated_query": str,
            "reasoning": str
        }
    """
    prompt = f"""You are a search query analyzer for a multimodal knowledge base containing images, PDFs, text documents, audio transcripts, and web pages.

Analyze the following user query and provide structured insights:

User Query: "{query}"

Return a JSON object with:
{{
    "intent": "<one of: find_specific, explore_topic, compare, recommend>",
    "suggested_file_types": ["<list of relevant types: image, text, pdf, audio, webpage>"],
    "key_concepts": ["<main concepts/entities from query>"],
    "reformulated_query": "<optimized query for embedding search>",
    "reasoning": "<brief explanation of your analysis>"
}}

Rules:
- If query mentions "image", "picture", "photo" → suggest "image" type
- If query mentions "document", "paper", "article" → suggest "pdf" or "text"
- If query mentions "audio", "recording", "speech" → suggest "audio"
- Keep reformulated_query concise and focused on semantic meaning
- Extract 2-5 key concepts

Return ONLY the JSON object, no extra text."""

    messages = [{"role": "user", "content": prompt}]
    
    try:
        result = await parse_json_response(messages, temperature=0.3)
        logger.info(f"Query analysis: intent={result.get('intent')}, types={result.get('suggested_file_types')}")
        return result
    except Exception as e:
        logger.error(f"Query analysis failed: {e}, using fallback")
        # Fallback to basic analysis
        return {
            "intent": "explore_topic",
            "suggested_file_types": [],
            "key_concepts": [query],
            "reformulated_query": query,
            "reasoning": "Fallback analysis (LLM unavailable)"
        }


# ══════════════════════════════════════════════════════════════════════
#  RESULT EXPLANATION
# ══════════════════════════════════════════════════════════════════════

async def explain_result(
    query: str,
    result: dict,
    xqdrant_explanation: Optional[dict] = None
) -> str:
    """
    Generate a natural language explanation for why a result matches the query.
    
    Args:
        query: Original user query
        result: Search result dict with file_path, file_type, summary, score
        xqdrant_explanation: Optional XQdrant dimension explanations
        
    Returns:
        Natural language explanation string
    """
    file_type = result.get("file_type", "unknown")
    file_path = result.get("file_path", "unknown")
    summary = result.get("summary", "No summary available")
    score = result.get("score", 0.0)
    
    # Build context for LLM
    context = f"""Query: "{query}"
Result Type: {file_type}
File: {file_path}
Score: {score:.4f}
Summary: {summary}"""
    
    if xqdrant_explanation:
        top_dims = xqdrant_explanation.get("top_dimensions", [])
        if top_dims:
            context += f"\n\nTop Contributing Dimensions: {', '.join([f'dim{d}' for d in top_dims[:5]])}"
    
    prompt = f"""You are an explainability agent for a semantic search system using CLIP embeddings (512-dimensional vectors in shared text-image space).

Explain why this search result matches the user's query. Focus on semantic similarity and cross-modal reasoning.

{context}

Provide a 2-3 sentence explanation that:
1. Identifies the key concepts that match between query and result
2. Explains the cross-modal reasoning if query and result are different types (e.g., text query → image result)
3. Mentions the confidence level based on the similarity score

Keep it natural and user-friendly. No technical jargon about embeddings.

Example format: "This {file_type} matches your query because..."

Return ONLY the explanation text, no extra formatting."""

    messages = [{"role": "user", "content": prompt}]
    
    try:
        explanation = await chat_completion(messages, temperature=0.5, max_tokens=512)
        return explanation.strip()
    except Exception as e:
        logger.error(f"Explanation generation failed: {e}")
        # Fallback to template-based explanation
        return f"This {file_type} matches your query with {score:.1%} confidence based on semantic similarity in the shared embedding space."


async def explain_batch_results(
    query: str,
    results: List[dict],
    analysis: Optional[dict] = None
) -> dict:
    """
    Generate a comprehensive explanation for a batch of search results.
    
    Args:
        query: Original user query
        results: List of search results
        analysis: Optional query analysis from analyze_query()
        
    Returns:
        {
            "overview": str,  # High-level summary of results
            "result_explanations": List[str],  # Per-result explanations
            "insights": List[str]  # Key insights/patterns
        }
    """
    if not results:
        return {
            "overview": "No results found matching your query.",
            "result_explanations": [],
            "insights": ["Try broadening your search terms or adjusting filters."]
        }
    
    # Build results summary for LLM
    results_summary = []
    for i, r in enumerate(results[:10], 1):  # Limit to top 10 for context
        results_summary.append(
            f"{i}. {r.get('file_type', 'unknown')} - {r.get('file_path', 'unknown')} "
            f"(score: {r.get('score', 0):.4f})"
        )
    
    results_text = "\n".join(results_summary)
    
    # Add query analysis context if available
    analysis_text = ""
    if analysis:
        analysis_text = f"""
Query Analysis:
- Intent: {analysis.get('intent', 'unknown')}
- Key Concepts: {', '.join(analysis.get('key_concepts', []))}
- Suggested Types: {', '.join(analysis.get('suggested_file_types', []))}
"""
    
    prompt = f"""You are an AI search explainability agent. Analyze these search results and provide insights.

Query: "{query}"
{analysis_text}

Results ({len(results)} total):
{results_text}

Provide a JSON response with:
{{
    "overview": "<2-3 sentence summary of what was found and how well it matches>",
    "insights": ["<3-5 key observations about the results>"]
}}

Insights should mention:
- Diversity of result types (cross-modal matches)
- Confidence levels (score distribution)
- Coverage of key concepts from the query
- Any surprising or interesting matches

Return ONLY the JSON object."""

    messages = [{"role": "user", "content": prompt}]
    
    try:
        explanation = await parse_json_response(messages, temperature=0.5)
        return {
            "overview": explanation.get("overview", "Results found matching your query."),
            "result_explanations": [],  # Filled separately if needed
            "insights": explanation.get("insights", [])
        }
    except Exception as e:
        logger.error(f"Batch explanation failed: {e}")
        # Fallback
        file_types = set(r.get("file_type", "unknown") for r in results)
        avg_score = sum(r.get("score", 0) for r in results) / len(results)
        
        return {
            "overview": f"Found {len(results)} results across {len(file_types)} different types with average similarity of {avg_score:.1%}.",
            "result_explanations": [],
            "insights": [
                f"Results include: {', '.join(sorted(file_types))}",
                f"Average confidence: {avg_score:.1%}",
                "Results span multiple modalities (cross-modal search)"
            ]
        }


# ══════════════════════════════════════════════════════════════════════
#  CROSS-MODAL REASONING
# ══════════════════════════════════════════════════════════════════════

async def explain_cross_modal_match(
    query: str,
    query_type: str,
    result: dict
) -> str:
    """
    Explain cross-modal matches (e.g., text query finding images).
    
    Args:
        query: User's search query
        query_type: Type of query ("text", "image", etc.)
        result: Search result from different modality
        
    Returns:
        Explanation of cross-modal matching
    """
    result_type = result.get("file_type", "unknown")
    
    if query_type == result_type:
        return ""  # Not cross-modal
    
    summary = result.get("summary", "")
    score = result.get("score", 0.0)
    
    prompt = f"""Explain how CLIP embeddings enable cross-modal semantic search between text and images.

User searched with: {query_type} query "{query}"
Found: {result_type} result (score: {score:.4f})
Content: {summary[:200]}

Explain in 1-2 sentences why a {query_type} query can match a {result_type} result in the shared CLIP embedding space.

Focus on:
- Semantic concepts that bridge modalities
- How CLIP learns unified representations

Keep it simple and user-friendly.

Return ONLY the explanation text."""

    messages = [{"role": "user", "content": prompt}]
    
    try:
        explanation = await chat_completion(messages, temperature=0.5, max_tokens=256)
        return explanation.strip()
    except Exception as e:
        logger.error(f"Cross-modal explanation failed: {e}")
        return f"This {result_type} matches your {query_type} query because both share similar semantic concepts in the AI's understanding."


# ══════════════════════════════════════════════════════════════════════
#  AGENT SEARCH (FULL PIPELINE)
# ══════════════════════════════════════════════════════════════════════

async def agent_search(
    query: str,
    limit: int = 10,
    file_type: Optional[str] = None,
    score_threshold: Optional[float] = None,
    explain: bool = True
) -> dict:
    """
    Perform agent-powered semantic search with full explainability.
    
    Pipeline:
    1. Analyze query with LLM (intent, concepts, reformulation)
    2. Embed query with CLIP
    3. Search Qdrant (with optional XQdrant explanations)
    4. Enrich with MongoDB metadata
    5. Generate explanations for results (if explain=True)
    6. Return enriched results with reasoning
    
    Args:
        query: User's natural language query
        limit: Maximum results
        file_type: Optional file type filter
        score_threshold: Minimum similarity score
        explain: Whether to generate LLM explanations
        
    Returns:
        {
            "query": str,
            "analysis": dict,  # Query analysis from LLM
            "results": List[dict],  # Search results with explanations
            "explanation": dict,  # Overall explanation
            "count": int,
            "execution_time_ms": float
        }
    """
    import time
    start_time = time.time()
    
    logger.info(f"Agent search: '{query[:50]}...' (limit={limit}, explain={explain})")
    
    # Step 1: Analyze query
    analysis = await analyze_query(query) if explain else None
    
    # Use reformulated query if available
    search_query = query
    if analysis and analysis.get("reformulated_query"):
        search_query = analysis["reformulated_query"]
        logger.info(f"Using reformulated query: '{search_query}'")
    
    # Step 2: Embed query
    mgr = get_embedding_manager()
    query_vector = mgr.embed_text(search_query).tolist()
    
    # Step 3: Build filter (use suggested types if no explicit filter)
    filter_payload = None
    if file_type:
        filter_payload = {
            "must": [{"key": "file_type", "match": {"value": file_type}}]
        }
    elif analysis and analysis.get("suggested_file_types") and len(analysis["suggested_file_types"]) == 1:
        # Use LLM suggestion if only one type suggested
        suggested_type = analysis["suggested_file_types"][0]
        logger.info(f"Using LLM-suggested file type: {suggested_type}")
        filter_payload = {
            "must": [{"key": "file_type", "match": {"value": suggested_type}}]
        }
    
    # Step 4: Search Qdrant (with explanations if needed)
    qdrant_results = await qdrant.search(
        vector=query_vector,
        limit=limit,
        with_explanation=explain,
        score_threshold=score_threshold,
        filter_payload=filter_payload,
    )
    
    # Step 5: Enrich with MongoDB metadata
    enriched_results = []
    for r in qdrant_results:
        qdrant_id = r["id"]
        score = r.get("score", 0.0)
        
        meta = await mongo.get_metadata_by_qdrant_id(qdrant_id)
        if not meta:
            meta = {
                "qdrant_id": qdrant_id,
                "file_path": r.get("payload", {}).get("file_path", "unknown"),
                "file_type": r.get("payload", {}).get("file_type", "unknown"),
                "summary": r.get("payload", {}).get("summary"),
            }
        
        result = {
            "qdrant_id": qdrant_id,
            "score": round(score, 4),
            "file_path": meta.get("file_path", "unknown"),
            "file_type": meta.get("file_type", "unknown"),
            "summary": meta.get("summary"),
            "ingested_at": meta.get("ingested_at"),
        }
        
        # Step 6: Generate per-result explanation (if enabled)
        if explain:
            xqdrant_explanation = r.get("score_explanation")
            result["explanation"] = await explain_result(
                query,
                result,
                xqdrant_explanation
            )
            result["xqdrant_explanation"] = xqdrant_explanation
        
        enriched_results.append(result)
    
    # Step 7: Generate overall explanation
    overall_explanation = None
    if explain and enriched_results:
        overall_explanation = await explain_batch_results(query, enriched_results, analysis)
    
    execution_time = (time.time() - start_time) * 1000  # ms
    
    logger.info(f"Agent search completed: {len(enriched_results)} results in {execution_time:.2f}ms")
    
    return {
        "query": query,
        "reformulated_query": search_query if analysis else None,
        "analysis": analysis,
        "results": enriched_results,
        "explanation": overall_explanation,
        "count": len(enriched_results),
        "execution_time_ms": round(execution_time, 2),
    }
