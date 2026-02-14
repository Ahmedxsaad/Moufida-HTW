import datetime
from typing import List

class KnowledgeGapMongo:
    def __init__(self, topic_name: str, gap_type: str, description: str, severity_score: float, supporting_memory_ids: List[str], created_at=None, resolved=False, _id=None):
        self.topic_name = topic_name
        self.gap_type = gap_type
        self.description = description
        self.severity_score = severity_score
        self.supporting_memory_ids = supporting_memory_ids
        self.created_at = created_at or datetime.datetime.utcnow()
        self.resolved = resolved
        self.id = str(_id) if _id else None

    def to_dict(self):
        return {
            "topic_name": self.topic_name,
            "gap_type": self.gap_type,
            "description": self.description,
            "severity_score": self.severity_score,
            "supporting_memory_ids": self.supporting_memory_ids,
            "created_at": self.created_at,
            "resolved": self.resolved,
        }
