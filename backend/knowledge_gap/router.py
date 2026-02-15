from fastapi import APIRouter, HTTPException
from typing import List

try:
    from knowledge_gap.service import get_gaps, get_gap_by_id, resolve_gap
    from knowledge_gap.schema import KnowledgeGap
except ImportError:
    from service import get_gaps, get_gap_by_id, resolve_gap
    from schema import KnowledgeGap

router = APIRouter()

@router.get("/knowledge-gaps", response_model=List[KnowledgeGap])
async def api_get_gaps():
    return await get_gaps()

@router.get("/knowledge-gaps/high-severity", response_model=List[KnowledgeGap])
async def api_get_high_severity_gaps():
    return await get_gaps(high_severity=True)

@router.get("/knowledge-gaps/{gap_id}", response_model=KnowledgeGap)
async def api_get_gap_by_id(gap_id: str):
    gap = await get_gap_by_id(gap_id)
    if not gap:
        raise HTTPException(404, "Gap not found")
    return gap

@router.post("/knowledge-gaps/{gap_id}/resolve")
async def api_resolve_gap(gap_id: str):
    if not await resolve_gap(gap_id):
        raise HTTPException(404, "Gap not found")
    return {"status": "resolved"}
