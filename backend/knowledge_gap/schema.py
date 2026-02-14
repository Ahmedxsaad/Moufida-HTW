from typing import List, Optional
from datetime import datetime
from pydantic import BaseModel

class KnowledgeGap(BaseModel):
    id: str
    topic_name: str
    gap_type: str
    description: str
    severity_score: float
    supporting_memory_ids: List[str]
    created_at: datetime
    resolved: bool = False

class KnowledgeGapCreate(BaseModel):
    topic_name: str
    gap_type: str
    description: str
    severity_score: float
    supporting_memory_ids: List[str]
